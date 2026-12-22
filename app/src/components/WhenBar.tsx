// "When?" chooser of the departure board: day pills (Today / Tomorrow / calendar) and, underneath,
// quick jumps through the day:  [ Now ] [ 16:00 ] [ 18:00 ] ...   Sits on the purple header.
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '../lib/i18n';
import { fmtTime, type DayNumber, type When } from '../lib/time';
import { font, useTheme } from '../lib/theme';
import { DayPicker } from './DayPicker';

const JUMPS = [6, 8, 10, 12, 14, 16, 18, 20, 22].map((h) => h * 60);

export function WhenBar({ day, from, now, onChange }: {
  day: DayNumber;
  /** Show departures from this minute on; null = from now (today) or the whole day (other days). */
  from: number | null;
  now: When;
  onChange: (day: DayNumber, from: number | null) => void;
}) {
  const c = useTheme();
  const { t } = useI18n();
  const isToday = day === now.day;
  const options: (number | null)[] = [null, ...JUMPS.filter((m) => !isToday || m > now.min)];

  return (
    <View style={{ gap: 10 }}>
      <DayPicker onBlue value={day} today={now.day} onChange={(d) => onChange(d, null)} />
      {options.length > 1 && (
        <ScrollView key={day} horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.row}>
          {options.map((m) => {
            const on = m === from;
            return (
              <Pressable
                key={String(m)}
                onPress={() => onChange(day, m)}
                hitSlop={{ top: 6, bottom: 6 }}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.chip, { backgroundColor: on ? '#FFFFFF' : 'rgba(255,255,255,0.14)' }]}
              >
                <Text style={[styles.text, { color: on ? c.board : '#FFFFFF' }]}>
                  {m === null ? (isToday ? t.now : t.wholeDay) : fmtTime(m)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { marginHorizontal: -16, flexGrow: 0 }, // chips scroll out under the panel's edges
  row: { gap: 6, paddingHorizontal: 16 },
  chip: { borderRadius: 999, paddingHorizontal: 13, height: 34, justifyContent: 'center' },
  text: { fontFamily: font.uiBold, fontSize: 14, fontVariant: ['tabular-nums'] },
});
