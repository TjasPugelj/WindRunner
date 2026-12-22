// Root layout: loads the fonts, wraps every screen with language + saved-routes state,
// and styles the stack navigator. Every screen draws its own coloured header.
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
import { NavigationBar } from 'expo-navigation-bar';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { View } from 'react-native';
import { StatusBar } from '../components/ScreenEdges';
import { FavouritesProvider } from '../lib/favourites';
import { I18nProvider } from '../lib/i18n';
import { LocationProvider } from '../lib/location';
import { SettingsProvider, useSettings } from '../lib/settings';
import { useTheme } from '../lib/theme';

// Keep the splash screen up until the fonts are ready.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <SettingsProvider>
      <Root />
    </SettingsProvider>
  );
}

function Root() {
  const [fontsLoaded, fontError] = useFonts({ SpaceGrotesk_500Medium, SpaceGrotesk_700Bold });
  const { loaded: settingsLoaded } = useSettings(); // light or dark?
  const c = useTheme();
  // Paint the Android window behind the app in the app colour too, so nothing black or white flashes through.
  useEffect(() => { if (settingsLoaded) SystemUI.setBackgroundColorAsync(c.bg).catch(() => {}); }, [c.bg, settingsLoaded]);
  const ready = settingsLoaded && (fontsLoaded || !!fontError); // a broken font must not lock the app: carry on with the system one
  useEffect(() => { if (ready) SplashScreen.hide(); }, [ready]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  return (
    <I18nProvider>
      <LocationProvider>
        <FavouritesProvider>
          <Navigator />
        </FavouritesProvider>
      </LocationProvider>
    </I18nProvider>
  );
}

function Navigator() {
  const c = useTheme();
  return (
    <>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      {/* Android: hide the system button bar so the app gets the whole screen (app.json does the same
          at launch). Swipe up from the bottom edge to bring the buttons back for a moment. */}
      <NavigationBar hidden style={c.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: c.bg },
          animation: 'slide_from_right',
        }}
      >
        {/* Transparent, so when opened from the home "Where to?" block (rect param) the screen can play
            the grow-from-the-block animation itself on top of the still visible home screen. */}
        <Stack.Screen
          name="connections"
          options={({ route }) => ({
            presentation: 'transparentModal',
            animation: (route.params as { rect?: string } | undefined)?.rect ? 'none' : 'fade',
            contentStyle: { backgroundColor: 'transparent' },
          })}
        />
      </Stack>
    </>
  );
}
