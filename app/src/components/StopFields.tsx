// White "From" / "To" fields with a yellow swap button (on a coloured header), plus the full-screen
// stop picker they open. Used by the "New route" screen.
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Stop } from '../data/types';
import { useI18n } from '../lib/i18n';
import { font, radius, useTheme } from '../lib/theme';
import { ColorHeader } from './ColorHeader';
import { StopSearch } from './StopSearch';
import { Icon, T } from './ui';

type Field = 'from' | 'to';
type Props = {
  from: Stop | null;
  to: Stop | null;
  onChange: (from: Stop | null, to: Stop | null) => void;
};

export function StopFields({ from, to, onChange }: Props) {
  const c = useTheme();
  const { t } = useI18n();
  const [picking, setPicking] = useState<Field | null>(null);

  // A filled dot for "from", a ring for "to" – like a route on a map.
  const field = (label: string, value: Stop | null, which: Field) => (
    <Pressable onPress={() => setPicking(which)} accessibilityRole="button" style={({ pressed }) => [styles.field, { backgroundColor: c.field }, pressed && { backgroundColor: c.cardHi }]}>
      <View style={[styles.dot, which === 'from' ? { backgroundColor: c.link } : { borderWidth: 3, borderColor: c.link }]} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.fieldLabel, { color: c.muted }]}>{label}</Text>
        <T bold style={{ fontSize: 17, color: value ? c.text : c.faint }} numberOfLines={1}>{value?.name ?? t.pickStop}</T>
      </View>
    </Pressable>
  );

  return (
    <View style={{ gap: 8 }}>
      {field(t.from, from, 'from')}
      {field(t.to, to, 'to')}
      <View style={styles.swapWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.swap}
          onPress={() => onChange(to, from)}
          style={({ pressed }) => [styles.swap, { backgroundColor: c.wind, borderColor: c.field }, pressed && { transform: [{ rotate: '180deg' }] }]}
        >
          <Icon name="swap-vertical" size={22} color={c.onWind} />
        </Pressable>
      </View>

      <Modal visible={picking !== null} animationType="slide" onRequestClose={() => setPicking(null)} statusBarTranslucent navigationBarTranslucent>
        {/* a Modal is its own window, so it needs its own safe-area measurements */}
        <SafeAreaProvider>
          <View style={{ flex: 1, backgroundColor: c.bg }}>
            <StopSearch
              header={(input) => (
                <ColorHeader title={picking === 'to' ? t.to : t.from} onBack={() => setPicking(null)}>{input}</ColorHeader>
              )}
              onPick={(s) => {
                if (picking === 'from') onChange(s, to); else onChange(from, s);
                setPicking(null);
              }}
            />
          </View>
        </SafeAreaProvider>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderRadius: radius - 2, paddingLeft: 17, paddingRight: 64, height: 60,
  },
  dot: { width: 14, height: 14, borderRadius: 7 },
  fieldLabel: { fontFamily: font.uiBold, fontSize: 12 },
  swapWrap: { position: 'absolute', right: 10, top: '50%', marginTop: -23 },
  swap: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', borderWidth: 3 },
});
