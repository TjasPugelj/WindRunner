// What the user saved, stored on the phone with AsyncStorage:
//   routes      – A -> B cards on the home screen
//   recentStops – the last few stops picked in a search, newest first
// We store stop *names* (the Stop id), because they stay the same when the timetable is rebuilt.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Mode } from '../data/types';

const ROUTES_KEY = 'favouriteRoutes.v1';
const RECENT_KEY = 'recentStops.v1';
const MAX_RECENT = 8;

/**
 * A saved A -> B pair shown as a card on the home screen. `mode`: only trains or only buses; without it, both.
 * `transfers`: also show journeys with a change; without it, whatever Settings says.
 */
export type FavRoute = { from: string; to: string; mode?: Mode; transfers?: boolean };

type Ctx = {
  /** False until everything has been read from storage (so we don't flash "nothing saved yet"). */
  loaded: boolean;
  routes: FavRoute[];
  /** Save a route; one that's already saved keeps its place and takes over the new `transfers`. */
  addRoute: (r: FavRoute) => void;
  removeRoute: (r: FavRoute) => void;
  /** Reorder: move the card at index `from` to index `to`. */
  moveRoute: (from: number, to: number) => void;
  recentStops: string[];
  addRecent: (id: string) => void;
};
const FavContext = createContext<Ctx>({
  loaded: false,
  routes: [], addRoute: () => {}, removeRoute: () => {}, moveRoute: () => {},
  recentStops: [], addRecent: () => {},
});

/** Tells saved routes apart: the same stops can have one card for trains and another for buses. */
export const routeKey = (r: FavRoute) => `${r.from}→${r.to}|${r.mode ?? ''}`;
const sameRoute = (a: FavRoute, b: FavRoute) => routeKey(a) === routeKey(b);

/** Read a saved list, falling back to an empty one if missing or broken. */
async function loadList<T>(key: string): Promise<T[]> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(key)) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const store = (key: string, list: unknown[]) => { AsyncStorage.setItem(key, JSON.stringify(list)).catch(() => {}); };

export function FavouritesProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [routes, setRoutes] = useState<FavRoute[]>([]);
  const [recentStops, setRecentStops] = useState<string[]>([]);

  // load once at startup
  useEffect(() => {
    Promise.all([loadList<FavRoute>(ROUTES_KEY), loadList<string>(RECENT_KEY)])
      .then(([r, recent]) => { setRoutes(r); setRecentStops(recent); setLoaded(true); });
  }, []);

  const addRoute = useCallback((r: FavRoute) => {
    setRoutes((prev) => {
      const next = prev.some((x) => sameRoute(x, r)) ? prev.map((x) => (sameRoute(x, r) ? r : x)) : [...prev, r]; // no duplicates
      store(ROUTES_KEY, next);
      return next;
    });
  }, []);

  const removeRoute = useCallback((r: FavRoute) => {
    setRoutes((prev) => {
      const next = prev.filter((x) => !sameRoute(x, r));
      store(ROUTES_KEY, next);
      return next;
    });
  }, []);

  const moveRoute = useCallback((from: number, to: number) => {
    setRoutes((prev) => {
      if (from === to || !prev[from]) return prev;
      const next = [...prev];
      const [r] = next.splice(from, 1);
      next.splice(to, 0, r);
      store(ROUTES_KEY, next);
      return next;
    });
  }, []);

  const addRecent = useCallback((id: string) => {
    setRecentStops((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, MAX_RECENT);
      store(RECENT_KEY, next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ loaded, routes, addRoute, removeRoute, moveRoute, recentStops, addRecent }),
    [loaded, routes, addRoute, removeRoute, moveRoute, recentStops, addRecent],
  );
  return <FavContext.Provider value={value}>{children}</FavContext.Provider>;
}

export const useFavourites = () => useContext(FavContext);
