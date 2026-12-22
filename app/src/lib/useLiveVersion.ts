// A number that goes up whenever new delays arrive from the server.
// Put it in an effect's dependency list to ask the provider again at that moment.
import { useSyncExternalStore } from 'react';
import { getLiveVersion, subscribeLive } from '../data/liveProvider';

export const useLiveVersion = () => useSyncExternalStore(subscribeLive, getLiveVersion, getLiveVersion);
