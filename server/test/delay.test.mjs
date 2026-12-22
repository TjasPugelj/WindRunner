// Unit tests: time zones, SIRI parsing and the GPS -> delay maths. No network, no GTFS needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildGeometry, candidatesOnLine, delayAt } from '../src/geometry.mjs';
import { localParts, localToEpoch, parseSiriTime, toLocalIso } from '../src/time.mjs';
import { journeyStops, netexToGtfsId, parseVehicleMonitoring, serviceLinkStops, vehicleMonitoringRequestXml } from '../src/siri.mjs';

const SAMPLE = readFileSync(new URL('./fixtures/vm-sample.xml', import.meta.url), 'utf8');

test('SIRI time without a timezone is Ljubljana local time (summer and winter)', () => {
  assert.equal(new Date(parseSiriTime('2023-08-30T07:19:35')).toISOString(), '2023-08-30T05:19:35.000Z'); // CEST +2
  assert.equal(new Date(parseSiriTime('2026-12-17T07:19:35')).toISOString(), '2026-12-17T06:19:35.000Z'); // CET +1
  assert.equal(new Date(parseSiriTime('2026-12-17T17:00:49.37Z')).toISOString(), '2026-12-17T17:00:49.370Z');
});

test('GTFS times past midnight and day helpers', () => {
  // 25:10 on 17 Dec = 01:10 on 18 Dec local = 00:10 UTC
  assert.equal(new Date(localToEpoch('20261217', 25 * 3600 + 600)).toISOString(), '2026-12-18T00:10:00.000Z');
  assert.deepEqual(localParts(Date.parse('2026-12-17T23:30:00Z')), { ymd: '20261218', sec: 1800, weekday: 4 });
  assert.equal(toLocalIso(Date.parse('2023-08-30T05:19:35Z')), '2023-08-30T07:19:35+02:00');
});

test('request times are UTC with Z (NAP returns zero vehicles for +01:00)', () => {
  const times = [...vehicleMonitoringRequestXml().matchAll(/<RequestTimestamp>([^<]*)/g)].map((m) => m[1]);
  assert.equal(times.length, 2);
  for (const t of times) assert.match(t, /Z$/);
});

test('NeTEx ids decode to GTFS ids', () => {
  assert.equal(netexToGtfsId('SI:SI0:ServiceJourney:00000000-1177-0008-0000-000000045cd2:IJPP'), '285906');
  assert.deepEqual(serviceLinkStops('SI:SI0:ServiceLink:00000000-1177-0003-0011-463800113ceb:IJPP'), { to: '1132088', from: '1129707' });
});

test('parses the NAP VehicleMonitoring sample', () => {
  const [v] = parseVehicleMonitoring(SAMPLE);
  assert.equal(v.tripId, '285906');
  assert.equal(v.vehicleRef, '950039');
  assert.equal(v.line, 'Jiršovci - Maribor AP (1170)');
  assert.equal(v.lat, 46.55489);
  assert.equal(v.lon, 15.652645);
  assert.equal(v.stopIds.length, 28); // 27 links -> 28 stops
  assert.equal(v.stopIds[0], '1129707'); // Selce/Sl.G.
  assert.equal(v.stopIds.at(-1), '1127365'); // Maribor AP
  assert.deepEqual(journeyStops([]), []);
});

test('empty delivery (what NAP returned on 17 Dec 2026) -> no vehicles', () => {
  const xml = '<ServiceDelivery xmlns="http://www.siri.org.uk/siri"><ResponseTimestamp>2026-12-17T18:00:49+01:00</ResponseTimestamp><VehicleMonitoringDelivery><ResponseTimestamp>2026-12-17T17:00:49Z</ResponseTimestamp></VehicleMonitoringDelivery></ServiceDelivery>';
  assert.deepEqual(parseVehicleMonitoring(xml), []);
});

// A straight 2 km road going east, stops at 0, 1000 and 2000 m.
// Timetable: stop A dep 08:00, stop B arr 08:02 dep 08:03, stop C arr 08:05.
const lat = 46.0, lon0 = 14.5;
const degPerM = 1 / (6371000 * Math.PI / 180 * Math.cos(lat * Math.PI / 180));
const at = (m) => ({ lat, lon: lon0 + m * degPerM });
const g = buildGeometry([[lat, lon0], [lat, at(2000).lon]], [at(0), at(1000), at(2000)]);
const T = (h, m, s = 0) => h * 3600 + m * 60 + s;
const times = [{ arr: T(8, 0), dep: T(8, 0) }, { arr: T(8, 2), dep: T(8, 3) }, { arr: T(8, 5), dep: T(8, 5) }];
const delay = (m, t) => delayAt(g, times, candidatesOnLine(g, at(m).lat, at(m).lon)[0].dist, t);

test('stops are placed along the route', () => {
  assert.deepEqual(g.stopDist.map(Math.round), [0, 1000, 2000]);
});

test('halfway between stops: scheduled 08:01 -> seen 08:03 = 2 min late', () => {
  assert.equal(Math.round(delay(500, T(8, 3))), 120);
  assert.equal(Math.round(delay(500, T(8, 0, 30))), -30); // early
});

test('waiting at a stop between its arrival and departure time is on time', () => {
  assert.equal(delay(1000, T(8, 2, 30)), 0);
  assert.equal(delay(1000, T(8, 6)), 180); // should have left at 08:03
});

test('before the first stop / at the end', () => {
  assert.equal(delay(0, T(7, 58)), null); // waiting to start, not late
  assert.equal(delay(0, T(8, 4)), 240); // should have left at 08:00
  assert.equal(delay(2000, T(8, 9)), null); // trip is over
});

test('a GPS fix far from the route is ignored', () => {
  assert.deepEqual(candidatesOnLine(g, lat + 0.01, at(500).lon), []); // ~1.1 km north
});
