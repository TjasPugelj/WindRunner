// Current Slovenian time that re-renders the component every 30 seconds,
// so countdowns ("in 5 min") and greyed-out past trips stay up to date.
import { useEffect, useState } from 'react';
import { nowInLjubljana, type When } from './time';

export function useNow(intervalMs = 30_000): When {
  const [now, setNow] = useState<When>(nowInLjubljana);
  useEffect(() => {
    const timer = setInterval(() => setNow(nowInLjubljana()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}
