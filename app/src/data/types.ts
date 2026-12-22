// Shared data types used by every screen.
// Screens only see these types – never the raw GTFS data – so the data source
// can change later (e.g. live data from your own server) without touching the UI.

import type { DayNumber } from '../lib/time';

export type Mode = 'bus' | 'train';

/** A stop/station. Stops with the same name are merged into one. */
export type Stop = {
  /** Stable key – the stop name. Use this to save routes. */
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Which kinds of vehicles call here. */
  modes: Mode[];
  /** Other main stations of the same town that a search from / to this stop covers too: "Celje" -> ["Celje AP"]. */
  includes: string[];
  /** `modes` of this stop and its `includes` together. */
  townModes: Mode[];
};

/** One vehicle leaving a stop. */
export type Departure = {
  /** Unique key for lists. */
  key: string;
  /** Opaque id that can be passed to getTrip() for the full stop list. */
  tripRef: string;
  /** Scheduled time, minutes after midnight of the requested day (may be > 1440 after midnight). */
  time: number;
  mode: Mode;
  operator: string;
  /** Line number, e.g. "N0084" or "Ž311". */
  line: string;
  /** Official name of the line, e.g. "Krško - Sevnica". The same for both directions, so don't show it for a ride. */
  routeName: string;
  /** Where the vehicle is heading (final stop). */
  headsign: string;
  /** Delay in minutes from live data. Always undefined for now (no live data yet). */
  delayMinutes?: number;
};

/** A direct ride from A to B (no transfers). */
export type Connection = {
  key: string;
  tripRef: string;
  mode: Mode;
  operator: string;
  line: string;
  /** From where you get on to the vehicle's last stop, see rideName(). */
  routeName: string;
  headsign: string;
  /** Where you actually get on / off; can be another station of the town you searched ("Celje AP" for "Celje"). */
  fromName: string;
  toName: string;
  dep: number;
  arr: number;
  delayMinutes?: number;
};

/** From A to B: one direct ride, or two rides with a change in between. */
export type Journey = {
  key: string;
  dep: number;
  arr: number;
  /** One leg = direct, two legs = one change. */
  legs: Connection[];
  /** Minutes on foot between the two stations of the change; 0 = same station (or a direct ride). */
  walkMin: number;
};

/** Journeys with a change: never, always, or only on days without any direct ride (screens also use 'on' once today's last one has left). */
export type Transfers = 'off' | 'on' | 'auto';

/** Full stop list of one trip. */
export type TripDetail = {
  mode: Mode;
  operator: string;
  line: string;
  stops: { name: string; arr: number; dep: number }[];
};

export type { DayNumber };
