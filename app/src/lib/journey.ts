// Small helpers for journeys with a change, shared by the result rows, route cards and the journey screen.
import type { Journey } from '../data/types';

const late = (minutes?: number) => Math.max(0, minutes ?? 0);

/** Minutes between arriving with the first ride and leaving with the second, known delays included. */
export const changeTime = ({ legs: [a, b] }: Journey) =>
  (b ? b.dep + late(b.delayMinutes) - a.arr - late(a.delayMinutes) : 0);

/** The first ride is so late that the second one will probably be gone. */
export const changeAtRisk = (j: Journey) =>
  j.legs.length > 1 && late(j.legs[0].delayMinutes) > 0 && changeTime(j) < j.walkMin + 2;

/**
 * What to call a ride: the station you get on at, then where the vehicle ends up, e.g. "Celje AP - Cmereška Gorca".
 * (The timetable's own line names don't work for this: one name covers both directions, so about one in six is backwards.)
 * A round trip that ends where you got on is named after the stop where you get off.
 */
export const rideName = (from: string, lastStop: string, to: string) => `${from} - ${lastStop === from ? to : lastStop}`;

/** Everything the journey screen needs, as one route parameter. */
export const packJourney = (j: Journey) => JSON.stringify(j);
export function unpackJourney(s?: string): Journey | undefined {
  try {
    const j = JSON.parse(s ?? '') as Journey;
    return Array.isArray(j.legs) && j.legs.length ? j : undefined;
  } catch {
    return undefined;
  }
}
