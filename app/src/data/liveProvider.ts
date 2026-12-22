// Live provider: the offline timetable + delays from the WindRunner server.
//
// It asks the server (which asks the NAP OJP API) for live departures from a stop, then matches
// them to our timetable trips by planned departure time + train/line number, and fills in `delayMinutes`.
// The timetable is returned immediately; delays are fetched in the background and added when they arrive.
// If the server isn't set or can't be reached, everything still works – just without delays.
//
// Server address: EXPO_PUBLIC_WINDRUNNER_API in app/.env (e.g. http://192.168.1.10:8787).
// This is only an address, not a secret – the API key stays on the server.

import type { TransitProvider } from './provider';
import { staticProvider } from './staticProvider';
import type { Connection, DayNumber, Mode } from './types';
import { nowInLjubljana } from '../lib/time';

const API = process.env.EXPO_PUBLIC_WINDRUNNER_API?.replace(/\/$/, '');
const CACHE_MS = 25_000; // ask again after this (screens re-query every 30 s)
const MAX_AGE_MS = 5 * 60_000;
const TIMEOUT_MS = 6000;
const RETRY_MS = 60_000;

/** What the server returns per departure (see server/src/ojp.mjs). */
type ServerDeparture = {
  line: string | null;
  trainNumber: string | null;
  mode: string | null;
  scheduled: string; // ISO time
  delayMinutes: number | null;
};

type CacheEntry = { at: number; data: ServerDeparture[] };
const cache = new Map<string, CacheEntry>();
const inFlight = new Set<string>();
/** After a failed request, leave the server alone for a while (phone is offline / not on the home Wi-Fi). */
let retryAfter = 0;

// ---------- "new delays arrived" signal ----------
// Screens never wait for the network: they get the timetable at once. When delays come in later,
// `version` goes up and useLiveVersion() makes the screens ask the provider again.
let version = 0;
const listeners = new Set<() => void>();
export const subscribeLive = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
export const getLiveVersion = () => version;

/** Fetch delays for a stop in the background; tells the screens only if something changed. */
async function refreshLive(stopName: string) {
  if (!API || inFlight.has(stopName) || Date.now() < retryAfter) return;
  inFlight.add(stopName);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${API}/v1/departures?stop=${encodeURIComponent(stopName)}`, { signal: ctrl.signal });
    // The server answered but has nothing for this stop: remember that, don't pause all other stops.
    if (!res.ok) { cache.set(stopName, { at: Date.now(), data: [] }); return; }
    const data: ServerDeparture[] = (await res.json()).departures ?? [];
    const before = JSON.stringify(cache.get(stopName)?.data ?? []);
    cache.set(stopName, { at: Date.now(), data });
    if (JSON.stringify(data) !== before) {
      version++;
      listeners.forEach((cb) => cb());
    }
  } catch {
    retryAfter = Date.now() + RETRY_MS;
  } finally {
    clearTimeout(timer);
    inFlight.delete(stopName);
  }
}

/** The delays we know right now (possibly none). Starts a background refresh when they're getting old. */
function knownLive(stopName: string): ServerDeparture[] {
  const hit = cache.get(stopName);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (age > CACHE_MS) void refreshLive(stopName);
  return hit && age < MAX_AGE_MS ? hit.data : []; // never show delays that are minutes out of date
}

/** Number inside a line name: "Ž3616" -> 3616, "N0084" -> 84, "LP" -> null. */
const lineNumber = (s: string | null | undefined) => {
  const m = s?.match(/\d+/);
  return m ? Number(m[0]) : null;
};
const sameMode = (ours: Mode, theirs: string | null) =>
  !theirs || (ours === 'train' ? /rail|train/i.test(theirs) : /bus|coach/i.test(theirs));

/**
 * Adds `delayMinutes` to timetable items (departures or connections) leaving from `stopName`.
 * Matching rule: same planned minute, and the same train/line number if both sides have one.
 * If only one live departure of the same mode leaves at that minute, we take it.
 */
function addDelays<T extends { line: string; mode: Mode; delayMinutes?: number }>(
  items: T[], stopName: string, day: DayNumber, plannedTime: (x: T) => number,
): T[] {
  // Live data only makes sense for today.
  if (!API || !items.length || day !== nowInLjubljana().day) return items;
  const live = knownLive(stopName);
  if (!live.length) return items;

  // Index live departures by planned minute on our timeline (minutes after midnight of `day`).
  const byMinute = new Map<number, ServerDeparture[]>();
  for (const d of live) {
    if (d.delayMinutes == null) continue;
    const w = nowInLjubljana(Date.parse(d.scheduled));
    const minute = w.min + (w.day - day) * 1440;
    byMinute.set(minute, [...(byMinute.get(minute) ?? []), d]);
  }

  return items.map((item) => {
    const candidates = (byMinute.get(plannedTime(item)) ?? []).filter((d) => sameMode(item.mode, d.mode));
    const ourNo = lineNumber(item.line);
    const match =
      candidates.find((d) => ourNo !== null && (lineNumber(d.trainNumber) === ourNo || lineNumber(d.line) === ourNo)) ??
      (candidates.length === 1 ? candidates[0] : undefined);
    return match ? { ...item, delayMinutes: match.delayMinutes ?? undefined } : item;
  });
}

const SECOND_RIDES = 4;

/** Delays for a mixed list of rides. We only know the delay at the departure stop; arrival is shown as planned. */
function withDelays(rides: Connection[], day: DayNumber): Connection[] {
  let out = rides;
  for (const name of new Set(rides.map((c) => c.fromName))) {
    const delayed = new Map(addDelays(rides.filter((c) => c.fromName === name), name, day, (c) => c.dep).map((c) => [c.key, c]));
    out = out.map((c) => delayed.get(c.key) ?? c);
  }
  return out;
}

export const liveProvider: TransitProvider = {
  ...staticProvider,

  async getDepartures(stopId, day, fromMin, opts) {
    if (!API || day !== nowInLjubljana().day) return staticProvider.getDepartures(stopId, day, fromMin, opts);
    // Also load the last hour, so a late train that was *planned* earlier but hasn't left yet still shows.
    const limit = opts?.limit ?? 80;
    const deps = await staticProvider.getDepartures(stopId, day, fromMin - 60, { ...opts, limit: limit + 40 });
    const late = addDelays(deps, stopId, day, (d) => d.time);
    return late.filter((d) => d.time + Math.max(0, d.delayMinutes ?? 0) >= fromMin).slice(0, limit);
  },

  async findConnections(fromId, toId, day, fromMin, opts) {
    const conns = await staticProvider.findConnections(fromId, toId, day, fromMin, opts);
    return withDelays(conns, day);
  },

  async findJourneys(fromId, toId, day, fromMin, opts) {
    const journeys = await staticProvider.findJourneys(fromId, toId, day, fromMin, opts);
    const now = nowInLjubljana();
    if (!API || day !== now.day) return journeys;
    // Every first ride, but second rides only for the next few journeys: each change station is a request.
    const soon = journeys.filter((j) => j.legs.length > 1 && j.arr >= now.min).slice(0, SECOND_RIDES);
    const wanted = [...journeys.map((j) => j.legs[0]), ...soon.map((j) => j.legs[1])];
    const late = new Map(withDelays(wanted, day).map((c) => [c.key, c]));
    return journeys.map((j) => ({ ...j, legs: j.legs.map((l) => late.get(l.key) ?? l) }));
  },
};

export const liveEnabled = !!API;
