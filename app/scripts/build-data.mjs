// WindRunner – timetable builder
// ---------------------------------------------------------------
// Downloads the national IJPP GTFS feed (DUJPP / NAP Slovenija, CC BY-SA 4.0),
// keeps only SŽ trains and Nomago and Arriva buses, and writes one compact JSON file
// (assets/data/timetable.json) that the app bundles and reads offline.
//
// Usage:
//   npm run build-data                 -> downloads the latest feed
//   npm run build-data -- some.zip     -> uses a local ZIP instead
//
// Why JSON and not SQLite? The filtered data is ~3 MB as JSON (≈0.7 MB gzipped),
// loads in well under a second on a phone, and needs no native module.
// A SQLite file with the same data plus indexes would be bigger.

import { unzipSync, strFromU8, gzipSync } from 'fflate';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FEED_URL = 'https://dujpp.si/gtfs/dujpp-ijpp.zip';
const RAW_DIR = join(ROOT, 'data', 'raw');
const RAW_ZIP = join(RAW_DIR, 'dujpp-ijpp.zip');
const OUT_DIR = join(ROOT, 'assets', 'data');
const OUT = join(OUT_DIR, 'timetable.json');

// Which operators to keep. Matched case-insensitively against agency_name.
// Each entry: [short label shown in the app, list of name fragments that match it]
const OPERATORS = [
  ['Nomago', ['nomago']],
  ['Arriva', ['arriva']],
  ['SŽ', ['sž - potniški promet', 'sž-potniški promet', 'slovenske železnice']],
];

const GTFS_FILES = [
  'agency.txt', 'stops.txt', 'routes.txt', 'trips.txt',
  'stop_times.txt', 'calendar.txt', 'calendar_dates.txt', 'feed_info.txt',
];

// ---------- 1. download ----------
mkdirSync(RAW_DIR, { recursive: true });
let zipPath = process.argv[2] ? resolve(process.argv[2]) : RAW_ZIP;
if (!process.argv[2]) {
  console.log(`Downloading ${FEED_URL} ...`);
  const res = await fetch(FEED_URL);
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  writeFileSync(RAW_ZIP, new Uint8Array(await res.arrayBuffer()));
}
if (!existsSync(zipPath)) throw new Error(`ZIP not found: ${zipPath}`);
const zipBytes = new Uint8Array(readFileSync(zipPath));
console.log(`ZIP: ${zipPath} (${mb(zipBytes.length)})`);

// ---------- 2. unzip (only the files we need; shapes.txt is huge) ----------
const files = unzipSync(zipBytes, { filter: (f) => GTFS_FILES.includes(f.name) });
// Keep a copy of the extracted text files in data/raw/gtfs for inspection.
mkdirSync(join(RAW_DIR, 'gtfs'), { recursive: true });
for (const [name, bytes] of Object.entries(files)) writeFileSync(join(RAW_DIR, 'gtfs', name), bytes);

/** Minimal RFC-4180 CSV parser. GTFS is UTF-8; strFromU8 decodes it so š/č/ž survive. */
function parseCsv(name) {
  if (!files[name]) return [];
  const text = strFromU8(files[name]).replace(/^﻿/, ''); // strip byte-order mark
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [header, ...data] = rows;
  const h = header.map((x) => x.trim());
  return data.map((r) => Object.fromEntries(h.map((k, i) => [k, (r[i] ?? '').trim()])));
}

// GTFS times can be past 24:00 (e.g. "25:10:00" = 01:10 the next morning) -> keep as minutes > 1440.
const toMin = (t) => { const [h, m] = t.split(':'); return +h * 60 + +m; };

// ---------- 3. agencies ----------
const agencies = parseCsv('agency.txt');
console.log(`\nAll agencies in the feed (${agencies.length}):`);
for (const a of agencies) console.log(`  ${a.agency_id.padStart(6)}  ${a.agency_name}`);

const agencyToOp = new Map(); // agency_id -> operator index
for (const a of agencies) {
  const name = a.agency_name.toLowerCase();
  const op = OPERATORS.findIndex(([, frags]) => frags.some((f) => name.includes(f)));
  if (op >= 0) agencyToOp.set(a.agency_id, op);
}
console.log('\nKept:');
for (const [id, op] of agencyToOp) console.log(`  ${id} -> ${OPERATORS[op][0]}  (${agencies.find((a) => a.agency_id === id).agency_name})`);
if (agencyToOp.size === 0) throw new Error('No matching agencies – check OPERATORS names above.');

// ---------- routes ----------
// route_type: 2 = rail, 3 = bus (also 100-117 rail / 700-717 bus in extended GTFS)
const modeOf = (type) => { const t = +type; return t === 2 || (t >= 100 && t < 200) ? 'train' : 'bus'; };
const routeIdx = new Map();
const routes = []; // [shortName, longName, operator, mode(0 bus/1 train), color]
for (const r of parseCsv('routes.txt')) {
  if (!agencyToOp.has(r.agency_id)) continue;
  routeIdx.set(r.route_id, routes.length);
  routes.push([r.route_short_name, r.route_long_name, agencyToOp.get(r.agency_id), modeOf(r.route_type) === 'train' ? 1 : 0, r.route_color || '']);
}

// ---------- trips ----------
const trips = new Map(); // trip_id -> { r, s, h, st: [] }
const serviceIds = new Set();
for (const t of parseCsv('trips.txt')) {
  if (!routeIdx.has(t.route_id)) continue;
  trips.set(t.trip_id, { r: routeIdx.get(t.route_id), s: t.service_id, h: t.trip_headsign || '', st: [] });
  serviceIds.add(t.service_id);
}

// ---------- stop_times ----------
for (const st of parseCsv('stop_times.txt')) {
  const trip = trips.get(st.trip_id);
  if (!trip) continue;
  const dep = st.departure_time || st.arrival_time;
  const arr = st.arrival_time || st.departure_time;
  if (!dep) continue; // untimed stop – skip in this demo
  trip.st.push([+st.stop_sequence, st.stop_id, toMin(arr), toMin(dep)]);
}

// ---------- 4. stops (only those used) ----------
// Stops with exactly the same name (e.g. two platforms of "Celje AP") are merged into one
// "place", so search shows each station once. Two villages that just share a name (Stranje) stay apart:
// the second one gets the nearest station's name added, e.g. "Stranje (Kamnik)".
const SAME_PLACE_KM = 10;
const km = (a, b) => 111.2 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));
const allStops = new Map(parseCsv('stops.txt').map((s) => [s.stop_id, s]));
const usedStopIds = new Set();
const placeIdx = new Map();
const places = []; // { name, lat, lon, n, modes }
const stopToPlace = new Map();
function placeFor(stopId) {
  let i = stopToPlace.get(stopId);
  if (i !== undefined) return i;
  const s = allStops.get(stopId);
  const name = (s?.stop_name ?? stopId).trim();
  const here = s && { lat: +s.stop_lat, lon: +s.stop_lon };
  const sameName = placeIdx.get(name) ?? [];
  i = sameName.find((j) => !here || !places[j].n || km(here, { lat: places[j].lat / places[j].n, lon: places[j].lon / places[j].n }) <= SAME_PLACE_KM);
  if (i === undefined) {
    i = places.length;
    placeIdx.set(name, [...sameName, i]);
    places.push({ name, lat: 0, lon: 0, n: 0, modes: 0 });
  }
  if (s) { const p = places[i]; p.lat += +s.stop_lat; p.lon += +s.stop_lon; p.n++; }
  stopToPlace.set(stopId, i);
  usedStopIds.add(stopId);
  return i;
}

// ---------- calendars ----------
const services = []; // [weekdayMask, startDay, endDay, addedDays[], removedDays[]]
const serviceIdx = new Map();
const svc = (id) => {
  if (!serviceIdx.has(id)) { serviceIdx.set(id, services.length); services.push([0, 0, 0, [], []]); }
  return serviceIdx.get(id);
};
// Dates are stored as "day numbers" (days since 1970-01-01) – small integers, easy to compare.
const dayToNum = (d) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)) / 864e5);
for (const c of parseCsv('calendar.txt')) {
  if (!serviceIds.has(c.service_id)) continue;
  const mask = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
    .reduce((m, d, i) => m | (c[d] === '1' ? 1 << i : 0), 0);
  const s = services[svc(c.service_id)];
  s[0] = mask; s[1] = dayToNum(c.start_date); s[2] = dayToNum(c.end_date);
}
for (const cd of parseCsv('calendar_dates.txt')) {
  if (!serviceIds.has(cd.service_id)) continue;
  services[svc(cd.service_id)][cd.exception_type === '1' ? 3 : 4].push(dayToNum(cd.date));
}

// ---------- 5. compact trips ----------
// Each trip: [route, service, headsign, place0, arr0, dep0, place1, arr1, dep1, ...]
//  - headsign: index into `headsigns`, or -1 = "use the last stop's name"
//  - times are minutes; the first is absolute, the rest are deltas from the previous time
const headsigns = [];
const headsignIdx = new Map();
const outTrips = [];
for (const t of trips.values()) {
  if (t.st.length < 2) continue;
  t.st.sort((a, b) => a[0] - b[0]);
  let h = -1;
  if (t.h) {
    if (!headsignIdx.has(t.h)) { headsignIdx.set(t.h, headsigns.length); headsigns.push(t.h); }
    h = headsignIdx.get(t.h);
  }
  const arr = [t.r, svc(t.s), h];
  let prev = 0;
  for (const [, stopId, a, d] of t.st) {
    const p = placeFor(stopId);
    places[p].modes |= routes[t.r][3] === 1 ? 2 : 1; // bit 1 = bus, bit 2 = train
    arr.push(p, a - prev, d - a);
    prev = d;
  }
  outTrips.push(arr);
}

// Names must be unique (the app uses them as ids), so tell places with the same name apart.
const middle = (p) => ({ lat: p.lat / (p.n || 1), lon: p.lon / (p.n || 1) });
for (const [name, same] of placeIdx) {
  for (const i of same.slice(1)) {
    const at = middle(places[i]);
    const towns = places.filter((p) => (p.modes & 2 || / AP$/.test(p.name)) && p.name !== name);
    const nearest = towns.sort((a, b) => km(at, middle(a)) - km(at, middle(b)))[0].name.replace(/ AP$/, '');
    const town = placeIdx.has(nearest.split(' ')[0]) ? nearest.split(' ')[0] : nearest; // "Kamnik Graben" -> "Kamnik"
    places[i].name = `${name} (${town})`;
    console.log(`  Same name, other place: "${name}" -> "${places[i].name}"`);
  }
}
if (new Set(places.map((p) => p.name)).size !== places.length) throw new Error('Two places still have the same name.');

const feedInfo = parseCsv('feed_info.txt')[0] ?? {};
const out = {
  version: feedInfo.feed_version ?? '',
  generated: new Date().toISOString(),
  operators: OPERATORS.map(([label]) => label),
  places: places.map((p) => [p.name, +(p.lat / (p.n || 1)).toFixed(5), +(p.lon / (p.n || 1)).toFixed(5), p.modes]),
  routes,
  headsigns,
  services,
  trips: outTrips,
};

mkdirSync(OUT_DIR, { recursive: true });
const json = JSON.stringify(out);
writeFileSync(OUT, json, 'utf8');
const bytes = Buffer.byteLength(json, 'utf8');

console.log('\nResult:');
console.log(`  GTFS stops kept : ${usedStopIds.size}  (merged by name into ${places.length} places)`);
console.log(`  routes kept     : ${routes.length}  (${routes.filter((r) => r[3] === 1).length} train, ${routes.filter((r) => r[3] === 0).length} bus)`);
console.log(`  trips kept      : ${outTrips.length}`);
console.log(`  services        : ${services.length}`);
console.log(`  feed version    : ${out.version}`);
console.log(`  output          : ${OUT}`);
console.log(`  size            : ${mb(bytes)} (${mb(gzipSync(Buffer.from(json)).length)} gzipped)`);

function mb(n) { return `${(n / 1024 / 1024).toFixed(2)} MB`; }
