// Coloured top panel shared by all screens except home and the connection search (which has its own,
// animated one): round back button, title, optional content below.
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../lib/i18n';
import { font, useTheme } from '../lib/theme';
import { StatusBar } from './ScreenEdges';
import { Icon, type IconName } from './ui';
import { Blobs, WHERE_PANEL_RADIUS } from './WhereDecor';

export function ColorHeader({ title, color, onColor = '#FFFFFF', onBack, children }: {
  title: string; color?: string;
  /** Text and icon colour on the panel; dark on amber. */
  onColor?: string;
  /** Instead of going back one screen (e.g. close a modal). */
  onBack?: () => void;
  children?: ReactNode;
}) {
  const c = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={[styles.panel, { backgroundColor: color ?? c.primary, paddingTop: insets.top + 8 }]}>
      <StatusBar style={onColor === '#FFFFFF' ? 'light' : 'dark'} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}><Blobs /></View>
      <View style={styles.row}>
        <HeaderButton icon="arrow-left" label={t.back} color={onColor} onPress={onBack ?? goBack} />
        <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.title, { color: onColor }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

/** Round see-through button for the header. */
function HeaderButton({ icon, label, onPress, color = '#FFFFFF' }: {
  icon: IconName; label: string; onPress: () => void; color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.btn, pressed && { opacity: 0.6 }]}
    >
      <Icon name={icon} size={22} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    overflow: 'hidden', paddingHorizontal: 16, paddingBottom: 18, gap: 14,
    borderBottomLeftRadius: WHERE_PANEL_RADIUS, borderBottomRightRadius: WHERE_PANEL_RADIUS,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 40 },
  title: { flex: 1, fontFamily: font.uiBold, fontSize: 26 },
  btn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center' },
});
