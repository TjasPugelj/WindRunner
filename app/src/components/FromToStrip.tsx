// "From ● - - - ○ To" strip of the blue "Where to?" block. With onPress the two chips are buttons.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '../lib/i18n';
import { font, useTheme } from '../lib/theme';

export function FromToStrip({ onPress }: { onPress?: (field: 'from' | 'to') => void }) {
  const c = useTheme();
  const { t } = useI18n();
  return (
    <View style={styles.strip}>
      <Pressable disabled={!onPress} onPress={() => onPress?.('from')} style={({ pressed }) => [styles.chip, { backgroundColor: c.field }, pressed && { opacity: 0.8 }]}>
        <View style={[styles.dot, { backgroundColor: c.link }]} />
        <Text style={[styles.chipText, { color: c.muted }]}>{t.from}</Text>
      </Pressable>
      <View style={styles.dots}>
        {[0, 1, 2, 3].map((i) => <View key={i} style={styles.dotSmall} />)}
      </View>
      <Pressable disabled={!onPress} onPress={() => onPress?.('to')} style={({ pressed }) => [styles.chip, { backgroundColor: c.field }, pressed && { opacity: 0.8 }]}>
        <View style={[styles.dot, { borderWidth: 3, borderColor: c.link }]} />
        <Text style={[styles.chipText, { color: c.muted }]}>{t.to}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chip: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10,
    borderRadius: 999, paddingHorizontal: 14, paddingVertical: 11,
  },
  chipText: { fontFamily: font.uiBold, fontSize: 15 },
  dot: { width: 13, height: 13, borderRadius: 7 },
  dots: { flexDirection: 'row', gap: 4 },
  dotSmall: { width: 4, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.7)' },
});
