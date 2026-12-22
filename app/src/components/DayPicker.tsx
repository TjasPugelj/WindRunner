// Day chooser for the connection search:   [ Today ] [ Tomorrow ] [ 📅 Fri 19.12. ]
// The calendar pill opens a month sheet (Monday first). Days the timetable has no service on are greyed out.
import { useEffect, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { provider } from '../data/provider';
import { useI18n } from '../lib/i18n';
import { dateParts, type DayNumber } from '../lib/time';
import { font, radius, useTheme } from '../lib/theme';
import { Icon, shadow } from './ui';

const DAY_MS = 864e5;
/** Day number of the 1st of a month (month 1..12). */
const firstOfMonth = (year: number, month: number) => Math.round(Date.UTC(year, month - 1, 1) / DAY_MS);

export function DayPicker({ value, today, onChange, onBlue = false }: {
  value: DayNumber; today: DayNumber; onChange: (d: DayNumber) => void;
  /** Sitting on a coloured panel (blue search, purple departures): selected = yellow, others = see-through white. */
  onBlue?: boolean;
}) {
  const c = useTheme();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const other = value !== today && value !== today + 1; // a date picked from the calendar
  const d = dateParts(value);
  const active = value === today ? 0 : value === today + 1 ? 1 : 2;

  // Where each pill sits, so the highlight can glide to it. Runs on the native thread:
  // it moves (translateX) and stretches (scaleX of a 100 px wide bar) – smooth even while the list reloads.
  const [boxes, setBoxes] = useState<{ x: number; w: number }[]>([]);
  const [hx] = useState(() => new Animated.Value(0));
  const [hw] = useState(() => new Animated.Value(1));
  const [placed, setPlaced] = useState(false);
  const target = boxes[active];
  useEffect(() => {
    if (!target || !placed) return; // first placement happens without animation in onLayout
    Animated.parallel([
      Animated.spring(hx, { toValue: target.x, friction: 8, tension: 90, useNativeDriver: true }),
      Animated.spring(hw, { toValue: target.w / 100, friction: 8, tension: 90, useNativeDriver: true }),
    ]).start();
  }, [target, placed, hx, hw]);

  const onColor = onBlue ? c.onWind : c.onPrimary; // text on the highlight
  const offColor = onBlue ? '#FFFFFF' : c.text;
  const pill = (i: number, onPress: () => void, children: React.ReactNode) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={i === 2 ? t.pickDate : undefined}
      accessibilityState={{ selected: i === active }}
      onLayout={(e) => {
        const { x, width } = e.nativeEvent.layout;
        setBoxes((prev) => { const next = [...prev]; next[i] = { x, w: width }; return next; });
        if (i === active && !placed) { hx.setValue(x); hw.setValue(width / 100); setPlaced(true); }
      }}
      style={({ pressed }) => [styles.pill, pressed && { transform: [{ scale: 0.96 }] }]}
    >
      {children}
    </Pressable>
  );
  const label = (on: boolean, text: string) => (
    <Text style={[styles.pillText, { color: on ? onColor : offColor }]}>{text}</Text>
  );

  return (
    <View style={styles.row}>
      {/* pill backgrounds (behind everything) */}
      {boxes.map((b, i) => b && (
        <View key={i} style={[styles.pillBg, { left: b.x, width: b.w }, onBlue ? { backgroundColor: 'rgba(255,255,255,0.18)' } : { backgroundColor: c.card, ...shadow }]} />
      ))}
      {/* the gliding highlight */}
      {placed && (
        <Animated.View
          style={[styles.highlight, {
            backgroundColor: onBlue ? c.wind : c.primary,
            transform: [{ translateX: hx }, { scaleX: hw }],
          }]}
        />
      )}
      {pill(0, () => onChange(today), label(active === 0, t.today))}
      {pill(1, () => onChange(today + 1), label(active === 1, t.tomorrow))}
      {pill(2, () => setOpen(true), (
        <>
          <Icon name="calendar-month" size={18} color={other ? onColor : onBlue ? '#FFFFFF' : c.link} />
          {other && label(true, `${t.weekdays[d.weekday]} ${d.date}.${d.month}.`)}
        </>
      ))}
      <CalendarSheet
        visible={open}
        value={value}
        today={today}
        onClose={() => setOpen(false)}
        onPick={(day) => { onChange(day); setOpen(false); }}
      />
    </View>
  );
}

function CalendarSheet({ visible, value, today, onClose, onPick }: {
  visible: boolean; value: DayNumber; today: DayNumber; onClose: () => void; onPick: (d: DayNumber) => void;
}) {
  const c = useTheme();
  const { t } = useI18n();
  const start = dateParts(value);
  const [ym, setYm] = useState({ year: start.year, month: start.month });
  const first = firstOfMonth(ym.year, ym.month);
  const days = firstOfMonth(ym.month === 12 ? ym.year + 1 : ym.year, ym.month === 12 ? 1 : ym.month + 1) - first;
  const lead = dateParts(first).weekday; // empty cells before the 1st (Monday first)
  const cells: (DayNumber | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => first + i),
  ];
  while (cells.length % 7) cells.push(null);
  const shift = (delta: number) => setYm(({ year, month }) => {
    const m = month + delta;
    return m < 1 ? { year: year - 1, month: 12 } : m > 12 ? { year: year + 1, month: 1 } : { year, month: m };
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={styles.backdrop} onPress={onClose}>
        {/* inner Pressable swallows taps so they don't close the sheet */}
        <Pressable style={[styles.sheet, { backgroundColor: c.card }]} onPress={() => {}}>
          <View style={[styles.head, { backgroundColor: c.primary }]}>
            <Text style={styles.headSmall}>{t.pickDate}</Text>
            <View style={styles.monthRow}>
              <Pressable onPress={() => shift(-1)} hitSlop={10} style={styles.arrow}>
                <Icon name="chevron-left" size={24} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.month}>{t.months[ym.month - 1]} {ym.year}</Text>
              <Pressable onPress={() => shift(1)} hitSlop={10} style={styles.arrow}>
                <Icon name="chevron-right" size={24} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>

          <View style={styles.grid}>
            {t.weekdays.map((w) => (
              <Text key={w} style={[styles.cell, styles.weekday, { color: c.faint }]}>{w.slice(0, 2)}</Text>
            ))}
            {cells.map((day, i) => {
              if (day === null) return <View key={'e' + i} style={styles.cell} />;
              const selected = day === value;
              const isToday = day === today;
              const off = day < today || !provider.hasService(day);
              return (
                <Pressable key={day} disabled={off} onPress={() => onPick(day)} style={styles.cell}>
                  <View style={[
                    styles.dayDot,
                    selected && { backgroundColor: c.primary },
                    !selected && isToday && { borderWidth: 2, borderColor: c.wind },
                  ]}>
                    <Text style={[styles.dayText, { color: selected ? c.onPrimary : off ? c.lineHi : c.text }]}>
                      {dateParts(day).date}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  pill: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderRadius: 999, paddingHorizontal: 16, height: 40,
  },
  pillText: { fontFamily: font.uiBold, fontSize: 15 },
  pillBg: { position: 'absolute', top: 0, height: 40, borderRadius: 20 },
  // 100 px wide, stretched to the pill's width from its left edge
  highlight: { position: 'absolute', left: 0, top: 0, width: 100, height: 40, borderRadius: 20, transformOrigin: 'left center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.45)', justifyContent: 'center', padding: 20 },
  sheet: { borderRadius: radius + 8, overflow: 'hidden' },
  head: { padding: 18, paddingBottom: 14, gap: 6 },
  headSmall: { color: 'rgba(255,255,255,0.75)', fontFamily: font.uiBold, fontSize: 13 },
  monthRow: { flexDirection: 'row', alignItems: 'center' },
  month: { flex: 1, textAlign: 'center', color: '#FFFFFF', fontFamily: font.uiBold, fontSize: 22, textTransform: 'capitalize' },
  arrow: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 12 },
  cell: { width: `${100 / 7}%`, height: 44, alignItems: 'center', justifyContent: 'center' },
  weekday: { fontFamily: font.uiBold, fontSize: 12, textAlign: 'center', textAlignVertical: 'center', height: 28 },
  dayDot: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontFamily: font.uiBold, fontSize: 15 },
});
