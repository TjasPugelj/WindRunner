// Distances and rough travel times. Everything is worked out on the phone from the straight-line distance,
// so nothing is sent anywhere – but it's an estimate, not a route along real streets.

export type LatLon = { lat: number; lon: number };

/** Straight-line distance in km. */
export const distanceKm = (a: LatLon, b: LatLon) =>
  Math.hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180));

/** Minutes on foot: streets are ~1.3x the straight line, 4.5 km/h. */
export const walkMinutes = (km: number) => Math.max(1, Math.ceil((km * 1.3 * 60) / 4.5));

/** Minutes by car, to the nearest 5: ~45 km/h around town, ~90 km/h beyond that, plus 5 min to park. */
export const driveMinutes = (km: number) => {
  const road = km * 1.35;
  const town = Math.min(road, 15);
  return Math.max(5, Math.round((5 + (town / 45 + (road - town) / 90) * 60) / 5) * 5);
};

export type TimeTo = { min: number; by: 'here' | 'walk' | 'car'; km: number };

const HERE_KM = 0.12; // close enough to say you're there
const WALK_KM = 3; // further than this nobody walks to a bus
const FAR_KM = 300; // abroad: a time to the station makes no sense

/** How long it takes to get to `stop`, or null when it's too far away to be useful. */
export function timeTo(me: LatLon, stop: LatLon): TimeTo | null {
  const km = distanceKm(me, stop);
  if (km > FAR_KM) return null;
  if (km <= HERE_KM) return { min: 0, by: 'here', km };
  return km <= WALK_KM ? { min: walkMinutes(km), by: 'walk', km } : { min: driveMinutes(km), by: 'car', km };
}

const NEARBY_KM = 30;
/** Will it leave before you can get there? Only judged when you're somewhere near the station. */
export const tooLate = (time: TimeTo | null, minutesAway: number) =>
  !!time && time.km <= NEARBY_KM && minutesAway >= 0 && time.min > minutesAway;
/** Worth showing on a home-screen card? (Not for a route at the other end of the country.) */
export const isNearby = (time: TimeTo | null) => !!time && time.km <= NEARBY_KM;
