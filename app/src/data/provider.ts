// The ONE place screens get data from.
//
// The offline timetable (bundled GTFS) lives in staticProvider.ts; liveProvider.ts wraps it and adds
// `delayMinutes` from the WindRunner server. Screens never need to know which one they talk to.

import type { Connection, DayNumber, Departure, Journey, Mode, Stop, Transfers, TripDetail } from './types';
import { liveProvider } from './liveProvider';

export interface TransitProvider {
  /** Diacritics-insensitive stop search ("sentjur" finds "Šentjur"). */
  searchStops(query: string, limit?: number): Stop[];
  /** Look up a stop by its id (= name). */
  getStop(id: string): Stop | undefined;
  /** Departures from a stop on `day` at or after `fromMin`. Async so a live source can plug in. */
  getDepartures(stopId: string, day: DayNumber, fromMin: number, opts?: { modes?: Mode[]; limit?: number }): Promise<Departure[]>;
  /** Direct trips that call at `fromId` and later at `toId`, or at the stations those include (see Stop.includes). */
  findConnections(fromId: string, toId: string, day: DayNumber, fromMin: number, opts?: { modes?: Mode[]; limit?: number }): Promise<Connection[]>;
  /** Direct rides plus, depending on `transfers` (default 'auto'), journeys with one change. Sorted by departure. */
  findJourneys(fromId: string, toId: string, day: DayNumber, fromMin: number, opts?: { modes?: Mode[]; limit?: number; transfers?: Transfers }): Promise<Journey[]>;
  /** Full stop list for a trip from a Departure/Connection. */
  getTrip(tripRef: string): TripDetail | undefined;
  /** False if the timetable has no services at all on that day (outside the feed's date range). */
  hasService(day: DayNumber): boolean;
  /** Info for the About screen. */
  info(): { feedVersion: string; generated: string };
}

// liveProvider = offline timetable + delays from our server (or just the timetable if no server is set).
export const provider: TransitProvider = liveProvider;
