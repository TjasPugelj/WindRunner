// GPS position -> delay. The maths, with no I/O, so it is easy to test.
//
//   1. Lay the trip's route line (GTFS shape) out flat in metres and measure the distance along it.
//   2. Put every stop on that line -> distance along the route of each stop.
//   3. Put the vehicle on that line -> how far along the route it is.
//   4. Interpolate the timetable at that distance -> when it SHOULD have been there.
//   5. delay = time of the GPS fix - scheduled time there.

const R = 6371000; // earth radius, m
const RAD = Math.PI / 180;

/** Max distance from the route line for a GPS fix to count as "on route". */
export const MAX_OFF_ROUTE_M = 150;
/** Within this distance of a stop the vehicle counts as "at the stop" (dwell rules apply). */
export const AT_STOP_M = 40;

/**
 * Build the route geometry.
 * @param {number[][]} points  route line [[lat, lon], ...] (GTFS shape, or the stops themselves if there is no shape)
 * @param {{lat:number, lon:number}[]} stops  stops of the trip, in order
 */
export function buildGeometry(points, stops) {
  const lat0 = points[0][0];
  const kx = R * RAD * Math.cos(lat0 * RAD); // metres per degree of longitude here
  const ky = R * RAD; // metres per degree of latitude
  const n = points.length;
  const xs = new Float64Array(n), ys = new Float64Array(n), cum = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    xs[i] = points[i][1] * kx;
    ys[i] = points[i][0] * ky;
    if (i) cum[i] = cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
  }
  const g = { xs, ys, cum, kx, ky, length: cum[n - 1], stopDist: [] };

  // Stops in order: search only forward from the previous stop, so routes that loop or
  // go in and out of the same street still get the stops in the right order.
  let fromSeg = 0;
  for (const s of stops) {
    const p = nearestOnLine(g, s.lat, s.lon, fromSeg, n - 2);
    g.stopDist.push(Math.max(p.dist, g.stopDist.at(-1) ?? 0));
    fromSeg = p.seg;
  }
  return g;
}

/** Closest point on segment i to (x, y). */
function onSegment(g, i, x, y) {
  const ax = g.xs[i], ay = g.ys[i], dx = g.xs[i + 1] - ax, dy = g.ys[i + 1] - ay;
  const len2 = dx * dx + dy * dy;
  const u = len2 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
  const px = ax + u * dx, py = ay + u * dy;
  return { off: Math.hypot(x - px, y - py), dist: g.cum[i] + u * Math.sqrt(len2), seg: i };
}

/** The single closest point on the line, segments fromSeg..toSeg. */
export function nearestOnLine(g, lat, lon, fromSeg = 0, toSeg = g.xs.length - 2) {
  const x = lon * g.kx, y = lat * g.ky;
  let best = { off: Infinity, dist: 0, seg: fromSeg };
  for (let i = fromSeg; i <= toSeg; i++) {
    const p = onSegment(g, i, x, y);
    if (p.off < best.off) best = p;
  }
  return best;
}

/**
 * All places along the route where the vehicle could be: one candidate per stretch of route that
 * passes within MAX_OFF_ROUTE_M. Usually one, but two or more where the route loops or doubles back.
 */
export function candidatesOnLine(g, lat, lon) {
  const x = lon * g.kx, y = lat * g.ky;
  const out = [];
  let run = null;
  for (let i = 0; i < g.xs.length - 1; i++) {
    const p = onSegment(g, i, x, y);
    if (p.off <= MAX_OFF_ROUTE_M) {
      if (!run || p.off < run.off) run = p;
    } else if (run) { out.push(run); run = null; }
  }
  if (run) out.push(run);
  return out;
}

/**
 * Delay in seconds for a vehicle `dist` metres along the route, seen at `t` (seconds on the trip's
 * service day). times = [{arr, dep}] per stop in seconds. Returns null when it can't be told
 * (vehicle before the first stop and not yet late, or past the last stop).
 */
export function delayAt(g, times, dist, t) {
  const sd = g.stopDist;
  const last = sd.length - 1;
  // At a stop: anywhere between scheduled arrival and departure is on time.
  for (let k = 0; k <= last; k++) {
    if (Math.abs(dist - sd[k]) <= AT_STOP_M) {
      if (k === last) return null; // arrived at the end – trip is over
      const { arr, dep } = times[k];
      if (k === 0) return t > dep ? t - dep : null; // waiting at the first stop: only "late" is meaningful
      return t < arr ? t - arr : t > dep ? t - dep : 0;
    }
  }
  if (dist < sd[0]) return t > times[0].dep ? t - times[0].dep : null;
  if (dist > sd[last]) return null;
  // Between stop k and k+1: linear between departure from k and arrival at k+1.
  let k = 0;
  while (k < last - 1 && dist > sd[k + 1]) k++;
  const span = sd[k + 1] - sd[k];
  const f = span > 0 ? (dist - sd[k]) / span : 0;
  const scheduled = times[k].dep + f * (times[k + 1].arr - times[k].dep);
  return t - scheduled;
}
