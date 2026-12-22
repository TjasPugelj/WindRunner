// Time helpers. The whole app works in Slovenian time (Europe/Ljubljana),
// no matter what time zone the phone is set to.
//
// Slovenia uses CET (UTC+1) in winter and CEST (UTC+2) in summer.
// EU rule: summer time runs from the last Sunday of March 01:00 UTC
// to the last Sunday of October 01:00 UTC. We compute it ourselves so we
// don't depend on the phone's Intl/time-zone support.

/** A "day number" = days since 1970-01-01. Easy to compare and do maths with. */
export type DayNumber = number;

/** Moment in Slovenian time: calendar day + minutes after midnight. */
export type When = { day: DayNumber; min: number };

const DAY_MS = 864e5;

/** UTC timestamp of the last Sunday of `month` (0-based) at 01:00 UTC. */
function lastSundayUtc(year: number, month: number) {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)); // day 0 of next month = last day of this month
  const sunday = lastDay.getUTCDate() - lastDay.getUTCDay();
  return Date.UTC(year, month, sunday, 1);
}

/** Offset of Ljubljana from UTC in minutes (60 or 120) at the given instant. */
export function ljubljanaOffsetMin(ms: number) {
  const year = new Date(ms).getUTCFullYear();
  const summer = ms >= lastSundayUtc(year, 2) && ms < lastSundayUtc(year, 9);
  return summer ? 120 : 60;
}

/** Current day + minute in Slovenia. */
export function nowInLjubljana(ms = Date.now()): When {
  const local = ms + ljubljanaOffsetMin(ms) * 60e3; // shift so UTC fields show Slovenian wall-clock time
  const day = Math.floor(local / DAY_MS);
  const min = Math.floor((local - day * DAY_MS) / 60e3);
  return { day, min };
}

/** Day of week for a day number: 0 = Monday ... 6 = Sunday. */
export const weekday = (day: DayNumber) => (new Date(day * DAY_MS).getUTCDay() + 6) % 7;

/** "14:05". Handles times past midnight (GTFS 25:10 -> "01:10"). */
export function fmtTime(min: number) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** "45 min" or "1 h 05 min". */
export function fmtDuration(min: number) {
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

/** Calendar date parts of a day number (for labels like "pet, 11. 12."). */
export function dateParts(day: DayNumber) {
  const d = new Date(day * DAY_MS);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, date: d.getUTCDate(), weekday: weekday(day) };
}
