// Live state: vehicle positions from SIRI -> delay per trip -> departures with delays.
//
// For every vehicle:
//   1. find its GTFS trip: the trip id hidden in VehicleJourneyRef, or else a trip with the same
//      stop sequence (from JourneyParts) that runs today
//   2. find which day it runs on (today, or yesterday for trips after midnight)
//   3. put the GPS fix on the route and compare with the timetable (geometry.mjs)
//   4. smooth the result a little, so the delay doesn't jump around with GPS noise

import { candidatesOnLine, delayAt } from './geometry.mjs';
import { addDays, localParts, localToEpoch, parseSiriTime, toLocalIso } from './time.mjs';
import { normName } from './gtfs.mjs';
import { parseVehicleMonitoring } from './siri.mjs';

const STALE_MS = 10 * 60_000; // ignore GPS fixes older than this
const FUTURE_MS = 2 * 60_000; // a fix from the future = broken clock on the vehicle
const MAX_LATE_S = 3 * 3600; // more than 3 h late = wrong trip/day, not a delay
const MAX_EARLY_S = 10 * 60; // nothing runs this early: the vehicle is linked to the wrong trip
const SMOOTH = 0.6; // weight of the new value (1 = no smoothing)

/** `modes`: which vehicles get delays, e.g. ['rail']. */
export function createLive(feed, { now = () => Date.now(), modes = ['rail', 'bus'] } = {}) {
  /** "tripId|ymd" -> { delaySec, dist, recordedAt, vehicle } */
  const state = new Map();
  let lastPoll = { at: null, vehicles: 0, matched: 0, trains: 0, error: null };

  /** Trips this vehicle could be on. */
  function candidateTrips(v) {
    return tripsOf(v).filter((t) => modes.includes(t.route.mode));
  }
  function tripsOf(v) {
    const byId = v.tripId && feed.trips.get(v.tripId);
    if (byId) return [byId];
    if (v.stopIds.length >= 2) return feed.tripsByPattern.get(v.stopIds.join('>')) ?? [];
    return [];
  }

  /**
   * Best (trip, day, position) for one vehicle: the combination with the smallest |delay|,
   * not going backwards along the route compared with the last fix.
   */
  function evaluate(v) {
    const t = parseSiriTime(v.recordedAt);
    if (!Number.isFinite(t) || now() - t > STALE_MS || t - now() > FUTURE_MS) return null;
    const today = localParts(t).ymd;
    let best = null;
    for (const trip of candidateTrips(v)) {
      const g = feed.geometry(trip);
      const positions = candidatesOnLine(g, v.lat, v.lon);
      if (!positions.length) continue;
      for (const ymd of [today, addDays(today, -1)]) {
        if (!feed.runsOn(trip, ymd)) continue;
        const sec = (t - localToEpoch(ymd, 0)) / 1000; // seconds on that service day
        const prev = state.get(`${trip.id}|${ymd}`);
        for (const p of positions) {
          if (prev && p.dist < prev.dist - 300) continue; // vehicles don't drive backwards
          const d = delayAt(g, trip.stops, p.dist, sec);
          if (d == null || d > MAX_LATE_S || d < -MAX_EARLY_S) continue;
          if (!best || Math.abs(d) < Math.abs(best.delaySec)) best = { trip, ymd, delaySec: d, dist: p.dist, t };
        }
      }
    }
    return best;
  }

  /** Feed one SIRI VehicleMonitoring response into the state. Returns how many vehicles matched. */
  function ingest(xml) {
    const vehicles = parseVehicleMonitoring(xml);
    let matched = 0;
    for (const v of vehicles) {
      const r = evaluate(v);
      if (!r) continue;
      matched++;
      const key = `${r.trip.id}|${r.ymd}`;
      const prev = state.get(key);
      const delaySec = prev && r.t > prev.recordedAt
        ? SMOOTH * r.delaySec + (1 - SMOOTH) * prev.delaySec
        : r.delaySec;
      state.set(key, {
        tripId: r.trip.id, ymd: r.ymd, delaySec, dist: r.dist, recordedAt: r.t,
        vehicle: { ref: v.vehicleRef, lat: v.lat, lon: v.lon, bearing: v.bearing },
      });
    }
    // forget old entries
    for (const [k, s] of state) if (now() - s.recordedAt > STALE_MS) state.delete(k);
    const trains = vehicles.filter((v) => /rail|train/i.test(v.mode) || tripsOf(v).some((t) => t.route.mode === 'rail')).length;
    lastPoll = { at: new Date(now()).toISOString(), vehicles: vehicles.length, trains, matched, error: null };
    return { vehicles: vehicles.length, trains, matched };
  }

  /** Current delay of a trip on a service day, in whole minutes, or null if we have no live data. */
  function delayMinutes(tripId, ymd) {
    const s = state.get(`${tripId}|${ymd}`);
    if (!s || now() - s.recordedAt > STALE_MS) return null;
    return Math.round(s.delaySec / 60);
  }

  /**
   * Departures from a stop (by name, as the app uses names) from 60 min ago to 4 h ahead,
   * with live delays where we have them. Same shape as the old OJP endpoint, so the app needs no change.
   */
  function departures(stopName, { limit = 60 } = {}) {
    const ids = feed.stopsByName.get(normName(stopName)) ?? [];
    const nowMs = now();
    const today = localParts(nowMs).ymd;
    const from = nowMs - 60 * 60_000, to = nowMs + 4 * 3600_000;
    const out = [];
    for (const id of ids) {
      for (const { trip, idx } of feed.tripsAtStop.get(id) ?? []) {
        if (idx === trip.stops.length - 1) continue; // arrives here and ends – not a departure
        for (const ymd of [addDays(today, -1), today]) {
          const dep = localToEpoch(ymd, trip.stops[idx].dep);
          if (dep < from || dep > to || !feed.runsOn(trip, ymd)) continue;
          const delay = delayMinutes(trip.id, ymd);
          out.push({
            line: trip.route.short || null,
            trainNumber: null,
            mode: trip.route.mode,
            destination: feed.destination(trip),
            operator: trip.route.operator,
            journeyRef: trip.id,
            scheduled: toLocalIso(dep),
            estimated: delay == null ? null : toLocalIso(dep + delay * 60_000),
            delayMinutes: delay,
            cancelled: false,
          });
        }
      }
    }
    return out.sort((a, b) => a.scheduled.localeCompare(b.scheduled)).slice(0, limit);
  }

  /** All vehicles we currently track, for /v1/vehicles. */
  function vehicles() {
    return [...state.values()].map((s) => {
      const trip = feed.trips.get(s.tripId);
      return {
        tripId: s.tripId, day: s.ymd, line: trip.route.short, mode: trip.route.mode, operator: trip.route.operator,
        destination: feed.destination(trip), delayMinutes: Math.round(s.delaySec / 60),
        recordedAt: toLocalIso(s.recordedAt), ...s.vehicle,
      };
    });
  }

  return { ingest, delayMinutes, departures, vehicles, status: () => ({ ...lastPoll, tracked: state.size }), setError: (e) => { lastPoll = { ...lastPoll, error: e } } };
}
