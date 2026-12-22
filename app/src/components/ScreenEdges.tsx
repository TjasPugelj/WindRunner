// The top and bottom edge of the screen. The app draws under both system bars, all the way to the edges.
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Platform, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Style = 'light' | 'dark';

// The status bars on screen in the order they were mounted: the last one decides.
const mounted: { current: Style }[] = [];
const apply = () => { const top = mounted[mounted.length - 1]; if (top) ExpoStatusBar.setStyle(top.current); };

/**
 * Colour of the clock and icons in the status bar. Always use this one, not <StatusBar> from
 * expo-status-bar or react-native: on Android those also call setHidden(false), and in Expo Go that
 * switches the window back to "stay above the button bar", which leaves an empty strip at the bottom.
 */
export const StatusBar = Platform.OS === 'android' ? AndroidStatusBar : ExpoStatusBar;

function AndroidStatusBar({ style }: { style: Style }) {
  const mine = useRef(style);
  useEffect(() => {
    mounted.push(mine);
    return () => { mounted.splice(mounted.indexOf(mine), 1); apply(); };
  }, []);
  // Android picks the colour itself when the phone switches between light and dark, so set ours again then.
  const phone = useColorScheme();
  useEffect(() => { mine.current = style; apply(); }, [style, phone]);
  return null;
}

/**
 * Goes at the end of a scrolling list: room for whatever covers the bottom of the screen (system
 * buttons, keyboard), so the last row can always be scrolled into view.
 */
export function BottomSpace() {
  const { bottom } = useSafeAreaInsets();
  // (metrics doesn't exist in the browser)
  const [keyboard, setKeyboard] = useState(() => Keyboard.metrics?.()?.height ?? 0);
  useEffect(() => {
    const subs = [
      Keyboard.addListener('keyboardDidShow', (e) => setKeyboard(e.endCoordinates.height)),
      Keyboard.addListener('keyboardDidHide', () => setKeyboard(0)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);
  // Android measures the keyboard from the top of the button bar, iOS from the edge of the screen.
  return <View style={{ height: Platform.OS === 'ios' && keyboard ? keyboard : keyboard + bottom }} />;
}
