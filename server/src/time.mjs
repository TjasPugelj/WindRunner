// Time helpers. Everything in the timetable is Ljubljana local time, so we convert carefully
// (summer/winter time!) between "service day + seconds" and real timestamps.

const TZ = 'Europe/Ljubljana';
const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
});
const WEEKDAYS = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/** Local date/time parts of an instant: { ymd: '20261217', sec: seconds after local midnight, weekday: 0=Mon }. */
export function localParts(epochMs) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(epochMs)).map((x) => [x.type, x.value]));
  return { ymd: `${p.year}${p.month}${p.day}`, sec: +p.hour * 3600 + +p.minute * 60 + +p.second, weekday: WEEKDAYS[p.weekday] };
}

/** Offset of Ljubljana from UTC at that instant, in ms (+1 h in winter, +2 h in summer). */
function offsetMs(epochMs) {
  const { ymd, sec } = localParts(epochMs);
  const asUtc = Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8)) + sec * 1000;
  return asUtc - Math.floor(epochMs / 1000) * 1000;
}

/**
 * Local "day + seconds" -> epoch ms. Seconds may be over 86400 (GTFS "25:10:00" = 01:10 next day).
 * Like GTFS we count from "noon minus 12 h", so times stay correct on the days the clocks change.
 */
export function localToEpoch(ymd, sec) {
  const noonUtc = Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8), 12);
  const noon = noonUtc - offsetMs(noonUtc - 2 * 3600_000); // local noon of that day
  return noon - 12 * 3600_000 + sec * 1000;
}

/** Add days to a 'YYYYMMDD' string. */
export function addDays(ymd, n) {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8) + n));
  return d.toISOString().slice(0, 10).replaceAll('-', '');
}

/** Weekday of a 'YYYYMMDD' date, 0 = Monday. */
export function weekdayOf(ymd) {
  return (new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8))).getUTCDay() + 6) % 7;
}

/**
 * Parse a SIRI timestamp. NAP sends RecordedAtTime WITHOUT a timezone ("2023-08-30T07:19:35"),
 * which is Ljubljana local time. Timestamps with "Z" or "+01:00" are parsed normally.
 */
export function parseSiriTime(s) {
  if (!s) return NaN;
  if (/(Z|[+-]\d\d:?\d\d)$/.test(s)) return Date.parse(s);
  const m = s.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(\.\d+)?/);
  if (!m) return NaN;
  return localToEpoch(`${m[1]}${m[2]}${m[3]}`, +m[4] * 3600 + +m[5] * 60 + +m[6]) + Math.round(+(m[7] ?? 0) * 1000);
}

/** ISO string with the local offset, e.g. 2026-12-17T18:05:00+01:00. */
export function toLocalIso(epochMs) {
  const { ymd, sec } = localParts(epochMs);
  const off = offsetMs(epochMs) / 60_000;
  const pad = (n) => String(n).padStart(2, '0');
  const hh = Math.floor(sec / 3600), mm = Math.floor(sec / 60) % 60, ss = sec % 60;
  return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}T${pad(hh)}:${pad(mm)}:${pad(ss)}` +
    `${off >= 0 ? '+' : '-'}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}
