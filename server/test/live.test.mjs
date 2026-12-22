// End-to-end test with the REAL GTFS timetable: take a real SŽ train and a real Nomago bus trip that runs today,
// put a fake bus on its route shape 2 minutes behind schedule, feed it in as SIRI XML in
// NAP's format, and check that the server reports +2 min at the next stops.
// Skipped when the GTFS ZIP isn't there (app: npm run build-data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadGtfs } from '../src/gtfs.mjs';
import { createLive } from '../src/live.mjs';
import { localParts, localToEpoch } from '../src/time.mjs';

const ZIP = fileURLToPath(new URL('../../app/data/raw/dujpp-ijpp.zip', import.meta.url));
const skip = !existsSync(ZIP) && 'GTFS ZIP not found';

/** Point `dist` metres along the trip's route line. */
function pointAlong(feed, trip, dist) {
  const g = feed.geometry(trip);
  let i = 0;
  while (i < g.cum.length - 2 && g.cum[i + 1] < dist) i++;
  const f = (dist - g.cum[i]) / (g.cum[i + 1] - g.cum[i] || 1);
  const x = g.xs[i] + f * (g.xs[i + 1] - g.xs[i]), y = g.ys[i] + f * (g.ys[i + 1] - g.ys[i]);
  return { lat: y / g.ky, lon: x / g.kx };
}

const hex = (n, len = 12) => Number(n).toString(16).padStart(len, '0');
const pad = (n) => String(n).padStart(2, '0');
const localStamp = (ms) => { // "2026-12-17T08:01:30" – no timezone, like NAP
  const { ymd, sec } = localParts(ms);
  return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6)}T${pad(Math.floor(sec / 3600))}:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}`;
};

function siriXml({ tripId, stopIds, lat, lon, recordedMs }) {
  const links = stopIds.slice(1).map((to, i) =>
    `<JourneyPartInfo><JourneyPartRef>SI:SI0:ServiceLink:00000000-1177-0003-${hex(to, 8).slice(0, 4)}-${hex(to, 8).slice(4)}${hex(stopIds[i], 8)}:IJPP</JourneyPartRef></JourneyPartInfo>`).join('');
  return `<ServiceDelivery xmlns="http://www.siri.org.uk/siri"><VehicleMonitoringDelivery><VehicleActivity>
    <RecordedAtTime>${localStamp(recordedMs)}</RecordedAtTime>
    <MonitoredVehicleJourney>
      <VehicleMode>bus</VehicleMode><PublishedLineName>test</PublishedLineName>
      <VehicleLocation><Longitude>${lon}</Longitude><Latitude>${lat}</Latitude></VehicleLocation>
      <VehicleJourneyRef>SI:SI0:ServiceJourney:00000000-1177-0008-0000-${hex(tripId)}:IJPP</VehicleJourneyRef>
      <VehicleRef>999</VehicleRef><JourneyParts>${links}</JourneyParts>
    </MonitoredVehicleJourney></VehicleActivity></VehicleMonitoringDelivery></ServiceDelivery>`;
}

let feedCache;
const getFeed = () => (feedCache ??= loadGtfs(ZIP));

for (const [mode, operator] of [['rail', /sž/i], ['bus', /nomago/i]]) test(`fake ${mode} vehicle 2 min late on a real trip -> +2 min`, { skip, timeout: 120_000 }, () => {
  const feed = getFeed();
  const today = localParts(Date.now()).ymd;

  // A trip of this mode running today, with a real shape and at least 6 stops.
  const trip = [...feed.trips.values()].find((t) =>
    t.route.mode === mode && operator.test(t.route.operator) && feed.shapes.has(t.shapeId) &&
    t.stops.length >= 6 && feed.runsOn(t, today) && t.stops[0].dep < 20 * 3600);
  assert.ok(trip, `no ${mode} trip found for today`);
  const g = feed.geometry(trip);

  // Halfway between stop 2 and stop 3: scheduled time there, then "seen" 120 s later.
  const dist = (g.stopDist[2] + g.stopDist[3]) / 2;
  const f = 0.5;
  const schedSec = trip.stops[2].dep + f * (trip.stops[3].arr - trip.stops[2].dep);
  const recordedMs = localToEpoch(today, schedSec + 120);
  const p = pointAlong(feed, trip, dist);
  const stopIds = trip.stops.map((s) => s.stopId);
  console.log(`  trip ${trip.id} ${trip.route.short} ${trip.route.long}, fake bus at ${p.lat.toFixed(5)},${p.lon.toFixed(5)}`);

  // 1) matched by the trip id hidden in VehicleJourneyRef
  const live = createLive(feed, { now: () => recordedMs + 5_000 });
  assert.deepEqual(live.ingest(siriXml({ tripId: trip.id, stopIds, ...p, recordedMs })), { vehicles: 1, trains: mode === 'rail' ? 1 : 0, matched: 1 });
  assert.equal(live.delayMinutes(trip.id, today), 2);

  // ...and the departure board of the next stop shows it
  const nextStop = feed.stops.get(trip.stops[3].stopId).name;
  const board = live.departures(nextStop);
  const row = board.find((d) => d.journeyRef === trip.id);
  assert.ok(row, `trip not on the departure board of ${nextStop}`);
  assert.equal(row.delayMinutes, 2);
  assert.equal(Date.parse(row.estimated) - Date.parse(row.scheduled), 120_000);

  // trains-only mode (the server default) ignores buses
  const railOnly = createLive(feed, { now: () => recordedMs + 5_000, modes: ['rail'] });
  assert.equal(railOnly.ingest(siriXml({ tripId: trip.id, stopIds, ...p, recordedMs })).matched, mode === 'rail' ? 1 : 0);

  // a fix from the future, or a trip "40 min early", is bad data and gets no delay
  const early = createLive(feed, { now: () => recordedMs - 40 * 60_000 });
  assert.equal(early.ingest(siriXml({ tripId: trip.id, stopIds, ...p, recordedMs })).matched, 0);
  assert.equal(early.ingest(siriXml({ tripId: trip.id, stopIds, ...p, recordedMs: recordedMs - 42 * 60_000 })).matched, 0);

  // 2) unknown trip id -> still matched by the stop sequence in JourneyParts
  const live2 = createLive(feed, { now: () => recordedMs + 5_000 });
  live2.ingest(siriXml({ tripId: 999999999, stopIds, ...p, recordedMs }));
  const found = live2.vehicles();
  assert.equal(found.length, 1);
  // Same stop pattern can have several trips today; the one closest to its timetable wins.
  // That must be our trip (+2) unless another trip with the same stops is scheduled even closer.
  assert.ok(Math.abs(found[0].delayMinutes) <= 2);
});
