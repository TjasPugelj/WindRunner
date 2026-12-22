// Preferences from the Settings screen, stored on the phone (the language lives in i18n.tsx).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const TRANSFERS_KEY = 'settings.transfers';
const STATION_TIME_KEY = 'settings.stationTime';
const APPEARANCE_KEY = 'settings.appearance';

/** 'auto' follows the phone's own light / dark setting. */
export type Appearance = 'auto' | 'light' | 'dark';

type Ctx = {
  /** False until the saved settings have been read, so the app doesn't start in the wrong colours. */
  loaded: boolean;
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  /** Show journeys with a change by default. Off: only when a search has no direct ride at all. */
  transfers: boolean;
  setTransfers: (on: boolean) => void;
  /** Use the phone's location to show how long it takes to get to the station. */
  stationTime: boolean;
  setStationTime: (on: boolean) => void;
};
const SettingsContext = createContext<Ctx>({
  loaded: false, appearance: 'auto', setAppearance: () => {},
  transfers: false, setTransfers: () => {}, stationTime: false, setStationTime: () => {},
});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [appearance, setAppearance] = useState<Appearance>('auto');
  const [transfers, setState] = useState(false);
  const [stationTime, setStation] = useState(false); // on by default, but only once we've read that it wasn't switched off
  useEffect(() => {
    AsyncStorage.getItem(APPEARANCE_KEY)
      .then((v) => { if (v === 'light' || v === 'dark') setAppearance(v); })
      .catch(() => {})
      .finally(() => setLoaded(true));
    AsyncStorage.getItem(TRANSFERS_KEY).then((v) => setState(v === '1')).catch(() => {});
    AsyncStorage.getItem(STATION_TIME_KEY).then((v) => setStation(v !== '0')).catch(() => {});
  }, []);
  const value = useMemo<Ctx>(() => ({
    loaded,
    appearance,
    setAppearance: (a) => { setAppearance(a); AsyncStorage.setItem(APPEARANCE_KEY, a).catch(() => {}); },
    transfers,
    setTransfers: (on) => { setState(on); AsyncStorage.setItem(TRANSFERS_KEY, on ? '1' : '0').catch(() => {}); },
    stationTime,
    setStationTime: (on) => { setStation(on); AsyncStorage.setItem(STATION_TIME_KEY, on ? '1' : '0').catch(() => {}); },
  }), [loaded, appearance, transfers, stationTime]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export const useSettings = () => useContext(SettingsContext);
