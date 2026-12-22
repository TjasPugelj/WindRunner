// Where the phone is, for "how long to the station". Only while the app is open, and the position never leaves
// the phone. Can be switched off in Settings.
//
// The system asks for permission the first time you search a connection (askOnce), not when the app starts.
import * as Location from 'expo-location';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Linking } from 'react-native';
import { provider } from '../data/provider';
import { timeTo, type LatLon, type TimeTo } from './geo';
import { useSettings } from './settings';

/** With only "approximate location" allowed a phone can be 2 km off: useless for a walking time. */
const MAX_ERROR_M = 500;
const LAST_KNOWN = { maxAge: 5 * 60_000, requiredAccuracy: MAX_ERROR_M };

type Ctx = {
  /** Undefined until we know, and whenever location is off, refused or too inaccurate. */
  me?: LatLon;
  allowed: boolean;
  /** Ask for permission if the user was never asked before. */
  askOnce: () => void;
  /** From the Settings switch: ask, or open the phone's settings when it was refused for good. */
  askAgain: () => void;
};
const LocationContext = createContext<Ctx>({ allowed: false, askOnce: () => {}, askAgain: () => {} });

export function LocationProvider({ children }: { children: ReactNode }) {
  const { stationTime } = useSettings();
  const [allowed, setAllowed] = useState(false);
  const [active, setActive] = useState(AppState.currentState !== 'background');
  const [me, setMe] = useState<LatLon>();
  const asked = useRef(false);

  // Look again whenever the app comes to the front: permission may have changed in the phone's settings.
  useEffect(() => {
    const check = () => Location.getForegroundPermissionsAsync().then((p) => setAllowed(p.granted)).catch(() => {});
    check();
    const sub = AppState.addEventListener('change', (s) => {
      setActive(s !== 'background');
      if (s === 'active') check();
    });
    return () => sub.remove();
  }, []);

  const on = stationTime && allowed;
  useEffect(() => {
    if (!on || !active) return;
    let stopped = false;
    let sub: Location.LocationSubscription | undefined;
    const use = (p: Location.LocationObject | null) => {
      if (stopped || !p) return;
      setMe((p.coords.accuracy ?? 0) <= MAX_ERROR_M ? { lat: p.coords.latitude, lon: p.coords.longitude } : undefined);
    };
    Location.getLastKnownPositionAsync(LAST_KNOWN).then(use).catch(() => {}); // instant, until the first real fix
    Location.watchPositionAsync(
      // ~100 m is plenty and easy on the battery; no pop-up asking to turn on better accuracy
      { accuracy: Location.Accuracy.Balanced, distanceInterval: 50, timeInterval: 20_000, mayShowUserSettingsDialog: false },
      use,
      () => {},
    ).then((s) => { if (stopped) s.remove(); else sub = s; }).catch(() => {}); // location is off on the phone
    return () => { stopped = true; sub?.remove(); };
  }, [on, active]);

  const askOnce = useCallback(() => {
    if (asked.current || !stationTime) return;
    asked.current = true;
    Location.getForegroundPermissionsAsync()
      .then((p) => (p.status === Location.PermissionStatus.UNDETERMINED ? Location.requestForegroundPermissionsAsync() : p))
      .then((p) => setAllowed(p.granted))
      .catch(() => {});
  }, [stationTime]);
  const askAgain = useCallback(() => {
    asked.current = true;
    Location.getForegroundPermissionsAsync()
      .then((p) => (p.granted || p.canAskAgain ? Location.requestForegroundPermissionsAsync() : Linking.openSettings().then(() => p)))
      .then((p) => setAllowed(p.granted))
      .catch(() => {});
  }, []);

  const value = useMemo<Ctx>(() => ({ me: on ? me : undefined, allowed, askOnce, askAgain }), [on, me, allowed, askOnce, askAgain]);
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export const useLocation = () => useContext(LocationContext);

/** Time from where you are to each of these stations (null = not known). */
export function useTimesTo(names: string[]): Map<string, TimeTo | null> {
  const { me } = useLocation();
  const key = names.join('|');
  return useMemo(() => new Map((key ? key.split('|') : []).map((name) => {
    const stop = me && provider.getStop(name);
    return [name, stop ? timeTo(me, stop) : null];
  })), [me, key]);
}
