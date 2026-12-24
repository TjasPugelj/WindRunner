// WindRunner look: a bright, friendly transport app. Light background, bold colour blocks,
// rounded shapes. One colour per job so the screen reads at a glance:
//   indigo  = search / main actions        purple = departures from a stop
//   sky     = trains (SŽ)                  amber  = buses (Nomago, Arriva)
//   red     = delays                       yellow = the wind in the logo

import { useColorScheme } from 'react-native';
import { useSettings } from './settings';

const light = {
  dark: false,
  bg: '#F1F4FA', // screen background
  card: '#FFFFFF',
  cardHi: '#F4F6FB', // pressed card
  field: '#FFFFFF', // From / To, search box and status line on a coloured header
  text: '#111827',
  muted: '#5B6475',
  faint: '#9AA3B2',
  line: '#E4E8F0',
  lineHi: '#CFD6E2',

  primary: '#3D5AFE', // indigo – backgrounds of main actions, always with white on top
  onPrimary: '#FFFFFF',
  link: '#3D5AFE', // indigo – text, icons and dots on a card or field
  primarySoft: '#E8ECFF',

  board: '#7C4DFF', // purple – the departure board of a stop
  wind: '#FFC233', // yellow – logo swoosh, selected things on blue
  onWind: '#111827',

  delay: '#F0384B', // red – text and icons
  delaySoft: '#FDE6E8',
  danger: '#F0384B', // red – background of a delete button
  bus: '#FFAA00', // Nomago amber
  train: '#0089D8', // SŽ sky blue (dark enough for white text)
};

export type Theme = typeof light;

/** Dark mode keeps the same bright blocks; only the paper around them goes dark (navy, not black). */
const dark: Theme = {
  dark: true,
  bg: '#12151F',
  card: '#1E2433',
  cardHi: '#283044',
  field: '#1E2433',
  text: '#F1F4FA',
  muted: '#A9B2C4',
  faint: '#7C879C',
  line: '#2C3448',
  lineHi: '#434E68',

  primary: '#3A55E8',
  onPrimary: '#FFFFFF',
  link: '#97A8FF',
  primarySoft: '#2A345F',

  board: '#6A43DB',
  wind: '#FFC233',
  onWind: '#111827',

  delay: '#FF7583',
  delaySoft: '#47242D',
  danger: '#E0344A',
  bus: '#FFAA00',
  train: '#0089D8',
};

/** Generous rounding – friendly, not sharp. */
export const radius = 16;

/** Fonts are loaded in app/_layout.tsx. Space Grotesk everywhere; "mono" = the bold digits style for times. */
export const font = {
  ui: 'SpaceGrotesk_500Medium',
  uiBold: 'SpaceGrotesk_700Bold',
  mono: 'SpaceGrotesk_500Medium',
  monoBold: 'SpaceGrotesk_700Bold',
};

/** Colour of a mode. */
export const modeColor = (c: Theme, mode: 'bus' | 'train') => (mode === 'train' ? c.train : c.bus);

/** Text / icon colour that stays readable on top of modeColor(): white on amber is too faint. */
export const onModeColor = (mode: 'bus' | 'train') => (mode === 'train' ? '#FFFFFF' : '#2B1B00');

/** The colours to use right now: the choice from Settings, or what the phone is set to. */
export function useTheme(): Theme {
  const { appearance } = useSettings();
  const phone = useColorScheme();
  return (appearance === 'auto' ? phone : appearance) === 'dark' ? dark : light;
}
