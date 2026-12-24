// Offline data provider: reads the compact timetable built by scripts/build-data.mjs
// (assets/data/timetable.json) and answers all queries in memory.

import type { TransitProvider } from './provider';
import { distanceKm, walkMinutes } from '../lib/geo';
import { rideName } from '../lib/journey';
import type { Connection, DayNumber, Departure, Journey, Mode, Stop, TripDetail } from './types';
import { weekday } from '../lib/time';

// ---------- raw file format (see build-data.mjs) ----------
type RawService = [mask: number, start: number, end: number, added: number[], removed: number[]];
type RawRoute = [shortName: string, longName: string, operator: number, mode: 0 | 1, color: string];
type Raw = {
  version: string;
  generated: string;
  operators: string[];
  places: [name: string, lat: number, lon: number, modes: number][];
  routes: RawRoute[];
  headsigns: string[];
  services: RawService[];
  trips: number[][];
};

// `require` makes Metro bundle the JSON into the app; it's parsed once at startup.
const raw: Raw = require('../../assets/data/timetable.json');

/** Lower-case, no diacritics, single spaces: "Šentjur/Celju" -> "sentjur/celju". */
export const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

// ---------- decode ----------
type Trip = { route: number; service: number; headsign: string; places: number[]; arr: number[]; dep: number[] };

/** `fullName`: only for stops with a shortened town name, e.g. "Sl.Bistrica" -> "Slovenska Bistrica". */
type Place = Omit<Stop, 'includes' | 'townModes'> & { key: string; busy: number; fullName?: string };
const stops: Place[] = raw.places.map(([name, lat, lon, m]) => ({
  id: name,
  name,
  lat,
  lon,
  modes: [...(m & 1 ? (['bus'] as Mode[]) : []), ...(m & 2 ? (['train'] as Mode[]) : [])],
  key: normalize(name),
  busy: 0,
}));
const stopIndexById = new Map(stops.map((s, i) => [s.id, i]));

const trips: Trip[] = raw.trips.map((t) => {
  const places: number[] = [], arr: number[] = [], dep: number[] = [];
  let time = 0;
  // after the 3 header fields come triples: place, delta to arrival, dwell (arrival -> departure)
  for (let i = 3; i < t.length; i += 3) {
    time += t[i + 1];
    places.push(t[i]);
    arr.push(time);
    time += t[i + 2];
    dep.push(time);
  }
  const headsign = t[2] >= 0 ? raw.headsigns[t[2]] : raw.places[places[places.length - 1]][0];
  return { route: t[0], service: t[1], headsign, places, arr, dep };
});

/** For each stop: every call there, packed into one number (a quarter of a million small arrays would slow down the start). */
const callsAt: number[][] = stops.map(() => []);
const CALL = 1000; // tripIndex * CALL + positionInTrip
const tripOf = (call: number) => Math.floor(call / CALL);
trips.forEach((t, ti) => {
  for (let i = 0; i < t.places.length; i++) callsAt[t.places[i]].push(ti * CALL + i);
});
stops.forEach((s, i) => { s.busy = callsAt[i].length; });

const modeOfTrip = (t: Trip): Mode => (raw.routes[t.route][3] === 1 ? 'train' : 'bus');

// ---------- calendar (calendar.txt + calendar_dates.txt) ----------
const activeCache = new Map<DayNumber, Uint8Array>();
/** Which services run on `day`: 1 = runs, 0 = not. */
function activeServices(day: DayNumber) {
  let a = activeCache.get(day);
  if (!a) {
    const bit = 1 << weekday(day); // Monday = bit 0
    a = new Uint8Array(raw.services.length);
    raw.services.forEach(([mask, start, end, added, removed], i) => {
      if (removed.includes(day)) a![i] = 0; // exception_type 2: cancelled that day
      else if (added.includes(day)) a![i] = 1; // exception_type 1: extra day
      else a![i] = day >= start && day <= end && (mask & bit) !== 0 ? 1 : 0;
    });
    activeCache.set(day, a);
  }
  return a;
}

/**
 * Offsets (in minutes) at which a trip appears on `day`'s timeline:
 *   0     -> the trip's service runs today
 *  -1440  -> it ran yesterday but continues past midnight (GTFS times like 24:30)
 */
function offsetsFor(trip: Trip, day: DayNumber): number[] {
  const out: number[] = [];
  if (activeServices(day)[trip.service]) out.push(0);
  if (trip.dep[trip.dep.length - 1] >= 1440 && activeServices(day - 1)[trip.service]) out.push(-1440);
  return out;
}

const tripRef = (ti: number, offset: number) => `${ti}:${offset}`;

function common(t: Trip) {
  const r = raw.routes[t.route];
  return { mode: modeOfTrip(t), operator: raw.operators[r[2]], line: r[0], routeName: r[1], headsign: t.headsign };
}

// ---------- towns with more than one main station ----------
// The train station is called just "Celje", the main bus station "Celje AP" (avtobusna postaja). Someone
// typing the town name wants both, so a plain town name also covers:
//   1. "<town> AP" and "<town> ŽP" (the bus stop at the train station), and the town's bus stop if its name
//      is shortened: Rogaška Slatina -> "Rog.Slatina"
//   2. if no regular bus stops at any of these: the town's busiest bus stop, e.g. Šentjur -> "Šentjur/Celju"
// Picking "Celje AP" itself still means only that station. Small street stops are never added.
const TOWN_KM = 3;
const MIN_CALLS = 10; // a "main" bus stop is used by at least this many trips

// Bus stops often shorten the town's name ("Sl.Bistrica", "Ravne na Kor.ZD"); train stations never do.
const FULL_NAME_KM = 5; // the station can be a bit outside the town
const words = (name: string) => name.toLowerCase().replace(/\./g, '. ').trim().split(/\s+/);
const fullNames = new Map<string, number>(); // "Slovenska Bistrica" -> the stop "Sl.Bistrica"
{
  const towns = new Map<string, { s: Place; w: string[] }[]>(); // by first letter
  for (const s of stops) {
    if (!s.modes.includes('train')) continue;
    const w = words(s.name);
    towns.set(w[0][0], [...(towns.get(w[0][0]) ?? []), { s, w }]);
  }
  stops.forEach((stop, i) => {
    if (!stop.name.includes('.') || !stop.modes.includes('bus')) return;
    const w = words(stop.name);
    let best: { s: Place; w: string[] } | undefined;
    for (const town of towns.get(w[0][0]) ?? []) {
      if (town.w.length > w.length || (best && best.w.length >= town.w.length)) continue;
      const short = stop.name !== town.s.name && !stop.name.startsWith(town.s.name + ' ');
      if (short && town.w.every((x, k) => (w[k].endsWith('.') ? x.startsWith(w[k].slice(0, -1)) : x === w[k]))
        && distanceKm(town.s, stop) <= FULL_NAME_KM) best = town;
    }
    if (!best) return;
    // the town in full + the rest of the stop's own name, e.g. "ŽP"
    let at = 0;
    for (const x of w.slice(0, best.w.length)) at = stop.name.toLowerCase().indexOf(x, at) + x.length;
    stop.fullName = `${best.s.name} ${stop.name.slice(at).trim()}`.trim();
    if (!fullNames.has(stop.fullName)) fullNames.set(stop.fullName, i);
  });
}

const isBus = (t: Trip) => modeOfTrip(t) === 'bus';
/** Regular buses call here (rail replacement buses run by SŽ don't count). */
const hasRegularBus = (p: number) =>
  callsAt[p].some((call) => {
    const trip = trips[tripOf(call)];
    return isBus(trip) && raw.operators[raw.routes[trip.route][2]] !== 'SŽ';
  });

const townCache = new Map<number, number[]>();
/** Indexes of the stations a search for stop `p` covers; `p` itself is always the first. */
function stationsOf(p: number): number[] {
  let group = townCache.get(p);
  if (!group) {
    const town = stops[p];
    const near = (i: number) => stops[i].busy > 0 && distanceKm(town, stops[i]) <= TOWN_KM;
    group = [p, ...['AP', 'ŽP'].map((x) => stopIndexById.get(`${town.name} ${x}`) ?? fullNames.get(`${town.name} ${x}`))
      .filter((i) => i !== undefined).filter(near)];
    const short = fullNames.get(town.name);
    if (short !== undefined && stops[short].busy > 0) group.push(short);
    if (town.modes.includes('train') && !group.some(hasRegularBus)) {
      let main = -1;
      stops.forEach((s, i) => {
        const name = s.fullName ?? s.name;
        if ((name.startsWith(town.name + ' ') || name.startsWith(town.name + '/'))
          && s.busy >= MIN_CALLS && s.busy > (main < 0 ? 0 : stops[main].busy) && near(i) && hasRegularBus(i)) main = i;
      });
      if (main >= 0) group.push(main);
    }
    townCache.set(p, group);
  }
  return group;
}

/** Internal place -> the Stop the screens see. */
function toStop(p: number): Stop {
  const { key: _k, busy: _b, fullName: _f, ...s } = stops[p];
  const group = stationsOf(p);
  const has = (m: Mode) => group.some((i) => stops[i].modes.includes(m));
  return { ...s, includes: group.slice(1).map((i) => stops[i].name), townModes: (['bus', 'train'] as Mode[]).filter(has) };
}

/**
 * The rides from any of `from` to any of `to` within one trip, as [board, alight] positions.
 * If the trip calls at several stations of a town, the one that was searched (first in the list) wins,
 * otherwise the last chance to get on / the first chance to get off.
 */
function ridesIn(trip: Trip, from: number[], to: number[]): [number, number][] {
  const out: [number, number][] = [];
  const { places, arr } = trip;
  let board = -1;
  for (let k = 0; k < places.length; k++) {
    if (board >= 0 && to.includes(places[k])) {
      let off = k;
      const exact = places.indexOf(to[0], k);
      if (exact > k && arr[exact] - arr[k] <= 15) off = exact;
      out.push([board, off]);
      board = -1;
      k = off;
    } else if (from.includes(places[k]) && !(board >= 0 && places[board] === from[0] && places[k] !== from[0])) {
      board = k;
    }
  }
  return out;
}

// ---------- journeys with one change ----------
const CHANGE_MIN = 3; // minutes needed to change at the same station
const MAX_WAIT = 120; // don't suggest waiting longer than this
const MAX_WALK_KM = 1.5;

const walkCache = new Map<number, [number, number][]>();
/** Where you can board after getting off at `p`: [place, minutes on foot]; first `p` itself, then e.g. Celje -> Celje AP. */
function changesAt(p: number): [number, number][] {
  if (!walkCache.size) {
    // built once: the stations of one town are linked to each other, in both directions
    stops.forEach((_, i) => walkCache.set(i, [[i, 0]]));
    const link = (a: number, b: number) => {
      const km = distanceKm(stops[a], stops[b]);
      const list = walkCache.get(a)!;
      if (km > MAX_WALK_KM || list.some(([q]) => q === b)) return;
      list.push([b, walkMinutes(km)]);
    };
    stops.forEach((_, i) => {
      const group = stationsOf(i);
      for (const a of group) for (const b of group) if (a !== b) link(a, b);
    });
  }
  return walkCache.get(p)!;
}

type Ride = { ti: number; offset: number; board: number; off: number; dep: number; arr: number };

const toConnection = (r: Ride): Connection => {
  const trip = trips[r.ti];
  const nameAt = (k: number) => stops[trip.places[k]].name;
  const fromName = nameAt(r.board);
  const toName = nameAt(r.off);
  return {
    key: `${r.ti}:${r.board}:${r.offset}`,
    tripRef: tripRef(r.ti, r.offset),
    ...common(trip),
    routeName: rideName(fromName, nameAt(trip.places.length - 1), toName),
    fromName,
    toName,
    dep: r.dep,
    arr: r.arr,
  };
};

const directJourney = (c: Connection): Journey => ({ key: c.key, dep: c.dep, arr: c.arr, legs: [c], walkMin: 0 });

/** For long calculations: `await breathe()` now and then lets the screen draw a frame once ~8 ms have been used. */
function slicer() {
  let start = Date.now();
  return async () => {
    if (Date.now() - start < 8) return;
    await new Promise<void>((resolve) => { setTimeout(resolve, 0); });
    start = Date.now();
  };
}

/**
 * All sensible journeys with exactly one change on `day`. For every ride out of `from` we take the change that
 * arrives first, then drop everything that isn't worth it: a journey stays only if nothing else leaves later
 * AND arrives earlier, and a change must be clearly better than the direct rides around it.
 */
async function findWithChange(from: number[], to: number[], day: DayNumber, direct: Connection[], modes?: Mode[]): Promise<Journey[]> {
  const breathe = slicer();
  const allowed = (t: Trip) => !modes || modes.includes(modeOfTrip(t));
  const tripsAt = (places: number[]) => new Set(places.flatMap((p) => callsAt[p].map(tripOf)));

  // 1. every way to board a ride that ends in `to`, grouped by the stop where you board
  const boardings = new Map<number, Ride[]>();
  for (const ti of tripsAt(to)) {
    await breathe();
    const trip = trips[ti];
    if (!allowed(trip)) continue;
    const offsets = offsetsFor(trip, day);
    if (activeServices(day + 1)[trip.service]) offsets.push(1440); // the second ride may leave after midnight
    if (!offsets.length) continue;
    let off = -1;
    for (let k = trip.places.length - 1; k >= 0; k--) {
      const p = trip.places[k];
      if (to.includes(p)) { off = k; continue; }
      if (from.includes(p)) { off = -1; continue; } // from here on it's a direct ride
      if (off < 0) continue;
      const list = boardings.get(p) ?? [];
      for (const offset of offsets) list.push({ ti, offset, board: k, off, dep: trip.dep[k] + offset, arr: trip.arr[off] + offset });
      boardings.set(p, list);
    }
  }
  for (const list of boardings.values()) list.sort((a, b) => a.dep - b.dep);

  // 2. ride out of `from` and look for the best change at every stop on the way
  type Found = { first: Ride; second: Ride; walk: number; busy: number };
  const found: Found[] = [];
  for (const ti of tripsAt(from)) {
    await breathe();
    const trip = trips[ti];
    if (!allowed(trip)) continue;
    for (const offset of offsetsFor(trip, day)) {
      let board = -1;
      let best: Found | null = null;
      for (let k = 0; k < trip.places.length; k++) {
        const p = trip.places[k];
        if (from.includes(p)) {
          if (board < 0 || trip.places[board] !== from[0] || p === from[0]) {
            if (best) found.push(best); // a loop line comes by twice: the first round counts too
            board = k;
            best = null;
          }
          continue;
        }
        if (board < 0) continue;
        if (to.includes(p)) break; // already there
        const arr = trip.arr[k] + offset;
        for (const [q, walk] of changesAt(p)) {
          const list = boardings.get(q);
          if (!list) continue;
          const ready = arr + walk + CHANGE_MIN;
          // first ride that can still be caught (binary search)
          let lo = 0, hi = list.length;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].dep < ready) lo = mid + 1; else hi = mid; }
          for (; lo < list.length && list[lo].dep <= arr + MAX_WAIT; lo++) {
            const second = list[lo];
            if (best && second.dep > best.second.arr) break;
            if (second.ti === ti) continue;
            // earliest arrival; if equal: less walking, then the busier (better served) station
            const d = best ? second.arr - best.second.arr || walk - best.walk || best.busy - stops[q].busy : -1;
            if (d < 0) best = { first: { ti, offset, board, off: k, dep: trip.dep[board] + offset, arr }, second, walk, busy: stops[q].busy };
          }
        }
      }
      if (best) found.push(best);
    }
  }

  // 3. keep only what's worth showing
  found.sort((a, b) => b.first.dep - a.first.dep || a.second.arr - b.second.arr || a.walk - b.walk);
  const kept: Found[] = [];
  let earliest = Infinity; // arrival of the best journey that leaves at the same time or later
  for (const f of found) {
    if (f.second.arr >= earliest) continue;
    earliest = f.second.arr;
    if (direct.some((d) => d.dep >= f.first.dep - 5 && d.arr <= f.second.arr + 10)) continue;
    kept.push(f);
  }
  const fastest = Math.min(...direct.map((d) => d.arr - d.dep), ...kept.map((f) => f.second.arr - f.first.dep));
  return kept
    .filter((f) => f.second.arr - f.first.dep <= fastest * 2 + 30)
    .map((f) => {
      const legs = [toConnection(f.first), toConnection(f.second)];
      return { key: `${legs[0].key}+${legs[1].key}`, dep: legs[0].dep, arr: legs[1].arr, legs, walkMin: f.walk };
    });
}

/** The change search takes a moment on a phone and screens ask again every minute, so remember the last few. */
const changeCache = new Map<string, Promise<Journey[]>>();
const CHANGE_CACHE_SIZE = 24;

/** All stations of both towns; a station can't be on both sides ("Celje" -> "Celje AP"). */
function endpoints(fromId: string, toId: string) {
  const a = stopIndexById.get(fromId);
  const b = stopIndexById.get(toId);
  if (a === undefined || b === undefined || a === b) return undefined;
  const from = stationsOf(a).filter((p) => p !== b);
  return { from, to: stationsOf(b).filter((p) => !from.includes(p)) };
}

// ---------- the provider ----------
export const staticProvider: TransitProvider = {
  searchStops(query, limit = 40) {
    const q = normalize(query);
    if (!q) return [];
    const starts: Place[] = [], wordStarts: Place[] = [], contains: Place[] = [];
    for (const s of stops) {
      if (s.busy === 0) continue;
      if (s.key.startsWith(q)) starts.push(s);
      else if (new RegExp(`[ /(-]${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(s.key)) wordStarts.push(s);
      else if (s.key.includes(q) || (s.fullName && normalize(s.fullName).startsWith(q))) contains.push(s);
    }
    // within each group: the exact name, then town names that cover several stations, then busier stops first
    // (so "Celje" comes before "Celje AP" and "Celje Lava")
    const rank = (s: Place) => (s.key === q ? 2 : stationsOf(stopIndexById.get(s.id)!).length > 1 ? 1 : 0);
    const best = (list: Place[]) => list.map((s) => ({ s, r: rank(s) })).sort((a, b) => b.r - a.r || b.s.busy - a.s.busy).map((x) => x.s);
    return [...best(starts), ...best(wordStarts), ...best(contains)].slice(0, limit).map((s) => toStop(stopIndexById.get(s.id)!));
  },

  getStop(id) {
    const i = stopIndexById.get(id);
    return i === undefined ? undefined : toStop(i);
  },

  async getDepartures(stopId, day, fromMin, opts = {}) {
    const p = stopIndexById.get(stopId);
    if (p === undefined) return [];
    const out: Departure[] = [];
    for (const call of callsAt[p]) {
      const ti = tripOf(call);
      const i = call % CALL;
      const trip = trips[ti];
      if (i === trip.places.length - 1) continue; // trip ends here – not a departure
      const c = common(trip);
      if (opts.modes && !opts.modes.includes(c.mode)) continue;
      for (const offset of offsetsFor(trip, day)) {
        const time = trip.dep[i] + offset;
        if (time < fromMin) continue;
        out.push({ key: `${ti}:${i}:${offset}`, tripRef: tripRef(ti, offset), time, ...c });
      }
    }
    out.sort((a, b) => a.time - b.time);
    return out.slice(0, opts.limit ?? 80);
  },

  async findConnections(fromId, toId, day, fromMin, opts = {}) {
    const ends = endpoints(fromId, toId);
    if (!ends) return [];
    const { from, to } = ends;
    const out: Connection[] = [];
    const candidates = new Set(from.flatMap((p) => callsAt[p].map(tripOf)));
    for (const ti of candidates) {
      const trip = trips[ti];
      if (opts.modes && !opts.modes.includes(modeOfTrip(trip))) continue;
      const rides = ridesIn(trip, from, to);
      if (!rides.length) continue;
      for (const offset of offsetsFor(trip, day)) {
        for (const [i, j] of rides) {
          const dep = trip.dep[i] + offset;
          if (dep < fromMin) continue;
          out.push(toConnection({ ti, offset, board: i, off: j, dep, arr: trip.arr[j] + offset }));
        }
      }
    }
    out.sort((x, y) => x.dep - y.dep || x.arr - y.arr);
    return out.slice(0, opts.limit ?? 40);
  },

  async findJourneys(fromId, toId, day, fromMin, { modes, limit = 40, transfers = 'auto' } = {}) {
    const ends = endpoints(fromId, toId);
    if (!ends) return [];
    const direct = await staticProvider.findConnections(fromId, toId, day, 0, { modes, limit: Infinity });
    let out = direct.map(directJourney);
    if (transfers === 'on' || (transfers === 'auto' && !direct.length)) {
      const cacheKey = [fromId, toId, day, modes?.join() ?? ''].join('|');
      let changes = changeCache.get(cacheKey);
      if (!changes) {
        changes = findWithChange(ends.from, ends.to, day, direct, modes);
        if (changeCache.size >= CHANGE_CACHE_SIZE) changeCache.delete(changeCache.keys().next().value!);
        changeCache.set(cacheKey, changes);
      }
      out = [...out, ...await changes].sort((x, y) => x.dep - y.dep || x.arr - y.arr);
    }
    return out.filter((j) => j.dep >= fromMin).slice(0, limit);
  },

  getTrip(ref) {
    const [ti, offset] = ref.split(':').map(Number);
    const trip = trips[ti];
    if (!trip) return undefined;
    const { headsign: _h, routeName: _r, ...c } = common(trip);
    return {
      ...c,
      stops: trip.places.map((p, i) => ({ name: stops[p].name, arr: trip.arr[i] + offset, dep: trip.dep[i] + offset })),
    } satisfies TripDetail;
  },

  hasService(day) {
    return activeServices(day).some((x) => x === 1);
  },

  info() {
    return { feedVersion: raw.version, generated: raw.generated };
  },
};
