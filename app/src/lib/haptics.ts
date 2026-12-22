// Small vibrations for the moments that deserve one. Android uses the system haptics
// (no VIBRATE permission needed), iOS the Taptic Engine; anywhere else nothing happens.
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const ignore = () => {};

/** Something was saved / removed, or a switch flipped. */
export function hapticTap() {
  if (Platform.OS === 'android') Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Context_Click).catch(ignore);
  else if (Platform.OS === 'ios') Haptics.selectionAsync().catch(ignore);
}

/** A card was picked up for dragging. */
export function hapticPickUp() {
  if (Platform.OS === 'android') Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Long_Press).catch(ignore);
  else if (Platform.OS === 'ios') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(ignore);
}
