// Loads the national GTFS timetable (the same ZIP the app is built from) into memory:
// stops, trips with their stop times, calendars and route shapes – only for Nomago, Arriva + SŽ.
//
// The ZIP is ~ 150 MB unpacked (shapes.txt alone is 133 MB), so we keep only what we need.

import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { buildGeometry } from './geometry.mjs';
import { weekdayOf } from './time.mjs';

// Same operators as the app (app/scripts/build-data.mjs). Matched in agency_name, case-insensitive.
const OPERATOR_FRAGMENTS = ['nomago', 'arriva', 'sž - potniški promet', 'sž-potniški promet', 'slovenske železnice'];

/** Split one CSV line, with "quoted, fields" support. */
function splitCsv(line) {
  if (!line.includes('"')) return line.split(',');
  const out = [];
  let field = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') { if (line[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(field); field = ''; }
    else field += c;
  }
  out.push(field);
  return out;
}

/** Call fn(cols, col) for each data row. col('name') -> index of that column. */
function eachRow(bytes, fn) {
  if (!bytes) return;
  const text = strFromU8(bytes).replace(/^﻿/, '');
  let start = 0, header = null;
  while (start < text.length) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    const line = text.slice(start, text[end - 1] === '\r' ? end - 1 : end);
    start = end + 1;
    if (!line) continue;
    const cols = splitCsv(line);
    if (!header) {
      header = new Map(cols.map((h, i) => [h.trim(), i]));
      continue;
    }
    fn(cols, (name) => header.get(name) ?? -1);
  }
}

const toSec = (t) => { const [h, m, s] = t.split(':'); return +h * 3600 + +m * 60 + +(s ?? 0); };

/** Stop name as a key: "Šentjur " -> "sentjur". */
export const normName = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

export function loadGtfs(zipPath) {
  const t0 = Date.now();
  const files = unzipSync(new Uint8Array(readFileSync(zipPath)));

  // ---- agencies -> keep Nomago, Arriva + SŽ ----
  const agencies = new Map();
  eachRow(files['agency.txt'], (c, col) => {
    const name = c[col('agency_name')].toLowerCase();
    if (OPERATOR_FRAGMENTS.some((f) => name.includes(f))) agencies.set(c[col('agency_id')], c[col('agency_name')]);
  });

  // ---- routes ----
  const routes = new Map();
  eachRow(files['routes.txt'], (c, col) => {
    const agency = c[col('agency_id')];
    if (!agencies.has(agency)) return;
    const type = +c[col('route_type')];
    routes.set(c[col('route_id')], {
      id: c[col('route_id')],
      short: c[col('route_short_name')] ?? '',
      long: c[col('route_long_name')] ?? '',
      mode: type === 2 || (type >= 100 && type < 200) ? 'rail' : 'bus',
      operator: agencies.get(agency),
    });
  });

  // ---- trips ----
  const trips = new Map();
  eachRow(files['trips.txt'], (c, col) => {
    const route = routes.get(c[col('route_id')]);
    if (!route) return;
    trips.set(c[col('trip_id')], {
      id: c[col('trip_id')], route, serviceId: c[col('service_id')], shapeId: c[col('shape_id')] ?? '', stops: [],
    });
  });

  // ---- stop_times ----
  eachRow(files['stop_times.txt'], (c, col) => {
    const trip = trips.get(c[col('trip_id')]);
    if (!trip) return;
    const arr = c[col('arrival_time')] || c[col('departure_time')];
    const dep = c[col('departure_time')] || arr;
    if (!dep) return;
    trip.stops.push({ seq: +c[col('stop_sequence')], stopId: c[col('stop_id')], arr: toSec(arr), dep: toSec(dep) });
  });
  for (const [id, t] of trips) {
    if (t.stops.length < 2) trips.delete(id);
    else t.stops.sort((a, b) => a.seq - b.seq);
  }

  // ---- stops ----
  const stops = new Map();
  eachRow(files['stops.txt'], (c, col) => {
    stops.set(c[col('stop_id')], { id: c[col('stop_id')], name: c[col('stop_name')].trim(), lat: +c[col('stop_lat')], lon: +c[col('stop_lon')] });
  });

  // ---- calendars ----
  const services = new Map();
  const svc = (id) => {
    if (!services.has(id)) services.set(id, { mask: 0, start: '', end: '', add: new Set(), remove: new Set() });
    return services.get(id);
  };
  eachRow(files['calendar.txt'], (c, col) => {
    const s = svc(c[col('service_id')]);
    s.mask = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
      .reduce((m, d, i) => m | (c[col(d)] === '1' ? 1 << i : 0), 0);
    s.start = c[col('start_date')];
    s.end = c[col('end_date')];
  });
  eachRow(files['calendar_dates.txt'], (c, col) => {
    const s = svc(c[col('service_id')]);
    (c[col('exception_type')] === '1' ? s.add : s.remove).add(c[col('date')]);
  });

  // ---- shapes: only the ones our trips use ----
  const neededShapes = new Set([...trips.values()].map((t) => t.shapeId).filter(Boolean));
  const shapeRows = new Map(); // shape_id -> [[seq, lat, lon], ...]
  eachRow(files['shapes.txt'], (c, col) => {
    const id = c[col('shape_id')];
    if (!neededShapes.has(id)) return;
    let a = shapeRows.get(id);
    if (!a) shapeRows.set(id, (a = []));
    a.push([+c[col('shape_pt_sequence')], +c[col('shape_pt_lat')], +c[col('shape_pt_lon')]]);
  });
  const shapes = new Map();
  for (const [id, a] of shapeRows) shapes.set(id, a.sort((x, y) => x[0] - y[0]).map(([, lat, lon]) => [lat, lon]));

  // ---- indexes ----
  const stopsByName = new Map(); // normName -> [stop ids]
  for (const s of stops.values()) {
    const k = normName(s.name);
    stopsByName.set(k, [...(stopsByName.get(k) ?? []), s.id]);
  }
  const tripsAtStop = new Map(); // stop id -> [{ trip, idx }]
  const tripsByPattern = new Map(); // "stopA>stopB>..." -> [trips]
  for (const t of trips.values()) {
    t.stops.forEach((st, idx) => {
      let a = tripsAtStop.get(st.stopId);
      if (!a) tripsAtStop.set(st.stopId, (a = []));
      a.push({ trip: t, idx });
    });
    const key = t.stops.map((s) => s.stopId).join('>');
    tripsByPattern.set(key, [...(tripsByPattern.get(key) ?? []), t]);
  }

  const feed = {
    stops, routes, trips, services, shapes, stopsByName, tripsAtStop, tripsByPattern,

    /** Does this trip run on that day ('YYYYMMDD')? */
    runsOn(trip, ymd) {
      const s = services.get(trip.serviceId);
      if (!s) return false;
      if (s.remove.has(ymd)) return false;
      if (s.add.has(ymd)) return true;
      return !!s.start && ymd >= s.start && ymd <= s.end && (s.mask & (1 << weekdayOf(ymd))) !== 0;
    },

    /** Route geometry of a trip (built on first use, then cached). Falls back to straight lines between stops. */
    geometry(trip) {
      if (trip.geom) return trip.geom;
      const stopPts = trip.stops.map((st) => stops.get(st.stopId)).filter(Boolean);
      const line = shapes.get(trip.shapeId);
      const points = line && line.length >= 2 ? line : stopPts.map((s) => [s.lat, s.lon]);
      trip.geom = buildGeometry(points, stopPts);
      return trip.geom;
    },

    /** Name of the last stop – the GTFS feed has no trip_headsign. */
    destination(trip) {
      return stops.get(trip.stops.at(-1).stopId)?.name ?? '';
    },
  };

  console.log(`GTFS loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${trips.size} trips, ${shapes.size} shapes, ${stops.size} stops (${[...agencies.values()].join(', ')})`);
  return feed;
}
