// Trip detail: all stops of one bus/train with times, drawn as a line diagram.
//   /trip?ref=<tripRef>&highlight=<boarding stop>&until=<alighting stop>&day=<day number>&delay=<minutes>
// While the trip is running, a little vehicle sits on the line where it should be right now
// (from the timetable plus the known delay – this is not GPS).
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ColorHeader } from '../components/ColorHeader';
import { BottomSpace } from '../components/ScreenEdges';
import { EmptyState, Icon, Mono, Pulse, T } from '../components/ui';
import { provider } from '../data/provider';
import type { TripDetail } from '../data/types';
import { useI18n } from '../lib/i18n';
import { dateParts, fmtDuration, fmtTime } from '../lib/time';
import { font, modeColor, onModeColor, useTheme } from '../lib/theme';
import { rideName } from '../lib/journey';
import { useNow } from '../lib/useNow';

const ROW = 48;

/**
 * Where the vehicle is at minute `min`: -1 = not left yet, stops.length - 1 = arrived,
 * otherwise a position along the stop list (2.5 = halfway between the 3rd and the 4th stop).
 */
function positionAt(stops: TripDetail['stops'], min: number) {
  if (min < stops[0].dep) return -1;
  for (let i = 0; i < stops.length - 1; i++) {
    if (min <= stops[i].dep) return i; // standing at this stop
    const next = stops[i + 1];
    if (min < next.arr) return i + (min - stops[i].dep) / (next.arr - stops[i].dep);
  }
  return stops.length - 1;
}

export default function TripScreen() {
  const params = useLocalSearchParams<{ ref: string; highlight?: string; until?: string; day?: string; delay?: string }>();
  const c = useTheme();
  const { t } = useI18n();
  const now = useNow(10_000);
  const [showEarlier, setShowEarlier] = useState(false);
  const trip = provider.getTrip(params.ref ?? '');
  if (!trip) {
    return (
      <View style={{ flex: 1 }}>
        <ColorHeader title={t.trip} />
        <EmptyState icon="map-marker-off-outline" text={t.noResults} />
      </View>
    );
  }

  const { stops, mode } = trip;
  const col = modeColor(c, mode);
  const fg = onModeColor(mode);
  const last = stops.length - 1;
  // Part of the ride you're on: from the highlighted stop to `until` (or the end).
  const start = Math.max(0, stops.findIndex((s) => s.name === params.highlight));
  const endFound = params.until ? stops.findIndex((s, i) => i > start && s.name === params.until) : -1;
  const end = endFound >= 0 ? endFound : last;

  // ---- where is it now? ----
  const day = params.day ? Number(params.day) : now.day;
  const delay = Math.max(0, Number(params.delay) || 0);
  const nowMin = (now.day - day) * 1440 + now.min - delay; // "now" on this trip's own timetable
  const pos = positionAt(stops, nowMin);
  const running = pos >= 0 && pos < last;

  const minutesToStart = stops[start].dep - nowMin;
  const d = dateParts(day);
  const status = running
    ? (Number.isInteger(pos) ? t.atStop(stops[pos].name) : t.nextStop(stops[Math.ceil(pos)].name))
    : pos >= last ? t.arrived
      : day > now.day ? t.leavesOn(`${t.weekdays[d.weekday]} ${d.date}.${d.month}.`)
        : t.leavesIn(t.inMin(minutesToStart));

  // Boarding in the middle of a long line: tuck the stops before yours away.
  const canCollapse = start > 2;
  const firstShown = canCollapse && !showEarlier ? start : 0;

  return (
    <View style={{ flex: 1 }}>
      <ColorHeader title={`${trip.operator} ${trip.line}`} color={col} onColor={fg}>
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <EndPoint time={stops[start].dep} name={stops[start].name} color={fg} />
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Icon name="arrow-right" size={22} color={fg} />
              <Mono bold style={{ color: fg, fontSize: 12 }}>{fmtDuration(stops[end].arr - stops[start].dep)}</Mono>
            </View>
            <EndPoint time={stops[end].arr} name={stops[end].name} color={fg} right />
          </View>
          {/* what's happening right now */}
          <View style={[styles.status, { backgroundColor: c.field }]}>
            {running ? <Pulse color={col} size={9} /> : <Icon name="clock-outline" size={16} color={c.muted} />}
            <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.uiBold, fontSize: 14, color: c.text }}>{status}</Text>
            {delay > 0
              ? <Text style={{ fontFamily: font.uiBold, fontSize: 13, color: c.delay }}>{t.delayed(delay)}</Text>
              : running && <Text style={{ fontFamily: font.ui, fontSize: 13, color: c.muted }}>{t.bySchedule}</Text>}
          </View>
        </View>
      </ColorHeader>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <T style={{ fontSize: 14, color: c.muted, marginBottom: 8 }} numberOfLines={2}>
          {rideName(stops[start].name, stops[last].name, stops[end].name)} · {t.stopCount(end - start + 1)}
        </T>

        {canCollapse && (
          <Pressable
            onPress={() => setShowEarlier((v) => !v)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.earlier, { backgroundColor: c.card }, pressed && { opacity: 0.6 }]}
          >
            <Icon name={showEarlier ? 'chevron-up' : 'chevron-down'} size={18} color={c.muted} />
            <T bold style={{ fontSize: 14, color: c.muted }}>{showEarlier ? t.hideStops : t.earlierStops(start)}</T>
          </Pressable>
        )}

        <View>
          {stops.slice(firstShown).map((s, i) => {
            const index = i + firstShown;
            return (
              <StopLine
                key={index}
                name={s.name}
                // where you get off, the arrival counts; everywhere else the departure
                time={index === end ? s.arr : s.dep}
                color={col}
                edge={index === start || index === end}
                inRide={index >= start && index <= end}
                // the line above / below this stop's dot is coloured when that stretch is part of your ride
                above={index === firstShown ? null : index > start && index <= end}
                below={index === last ? null : index >= start && index < end}
                passed={pos > index}
                onPress={() => router.push({ pathname: '/stop', params: { id: s.name } })}
              />
            );
          })}
          {running && pos >= firstShown && (
            <View
              pointerEvents="none"
              style={[styles.vehicle, { backgroundColor: col, borderColor: c.bg, top: (pos - firstShown + 0.5) * ROW - 15 }]}
            >
              <Icon name={mode} size={16} color={fg} />
            </View>
          )}
        </View>
        <BottomSpace />
      </ScrollView>
    </View>
  );
}

/** Big time with the stop name underneath. */
function EndPoint({ time, name, color, right }: { time: number; name: string; color: string; right?: boolean }) {
  const align = right ? 'right' : 'left';
  return (
    <View style={{ flex: 1 }}>
      <Mono bold style={{ fontSize: 30, color, textAlign: align }}>{fmtTime(time)}</Mono>
      <T bold numberOfLines={1} style={{ fontSize: 15, color, textAlign: align }}>{name}</T>
    </View>
  );
}

/** One stop: time, dot on the line, name. Tap = departures from that stop. */
function StopLine({ name, time, color, edge, inRide, above, below, passed, onPress }: {
  name: string; time: number; color: string; edge: boolean; inRide: boolean;
  above: boolean | null; below: boolean | null; passed: boolean; onPress: () => void;
}) {
  const c = useTheme();
  const text = !inRide ? c.faint : passed ? c.muted : c.text;
  const line = (lit: boolean) => ({ backgroundColor: lit ? color : c.lineHi, width: lit ? 4 : 2, left: lit ? 13 : 14 });
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.stop, pressed && { opacity: 0.5 }]}>
      <Mono bold={edge} style={{ width: 50, fontSize: 15, color: text }}>{fmtTime(time)}</Mono>
      <View style={{ width: 30, height: ROW }}>
        {above !== null && <View style={[styles.line, { top: 0 }, line(above)]} />}
        {below !== null && <View style={[styles.line, { bottom: 0 }, line(below)]} />}
        <View style={edge
          ? { position: 'absolute', left: 6, top: ROW / 2 - 9, width: 18, height: 18, borderRadius: 9, backgroundColor: c.card, borderWidth: 5, borderColor: color }
          : { position: 'absolute', left: 10, top: ROW / 2 - 5, width: 10, height: 10, borderRadius: 5, backgroundColor: c.card, borderWidth: 2, borderColor: inRide ? color : c.lineHi }}
        />
      </View>
      <T bold={edge} style={{ flex: 1, fontSize: edge ? 17 : 16, color: text }} numberOfLines={1}>{name}</T>
      <Icon name="chevron-right" size={18} color={c.lineHi} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  status: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: 999, paddingHorizontal: 14, height: 38,
  },
  earlier: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, borderRadius: 999, paddingHorizontal: 14, height: 36, marginBottom: 4 },
  stop: { flexDirection: 'row', alignItems: 'center', height: ROW, gap: 8 },
  line: { position: 'absolute', height: ROW / 2 },
  // centred on the line: 50 (time) + 8 (gap) + 15 (half of the line column) - 15 (half of itself)
  vehicle: {
    position: 'absolute', left: 58, width: 30, height: 30, borderRadius: 15, borderWidth: 3,
    alignItems: 'center', justifyContent: 'center',
  },
});
