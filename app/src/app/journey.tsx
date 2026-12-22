// A journey with one change: first ride, the change (how long, walk or not), second ride.
//   /journey?j=<packed Journey>&day=<day number>       Tap a ride for all its stops.
import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ColorHeader } from '../components/ColorHeader';
import { BottomSpace } from '../components/ScreenEdges';
import { Card, EmptyState, Icon, LineBadge, ModeIcon, Mono, T } from '../components/ui';
import { provider } from '../data/provider';
import type { Connection } from '../data/types';
import { useI18n } from '../lib/i18n';
import { changeAtRisk, changeTime, unpackJourney } from '../lib/journey';
import { font, modeColor, useTheme } from '../lib/theme';
import { dateParts, fmtDuration, fmtTime } from '../lib/time';
import { useNow } from '../lib/useNow';

export default function JourneyScreen() {
  const params = useLocalSearchParams<{ j?: string; day?: string }>();
  const c = useTheme();
  const { t } = useI18n();
  const now = useNow();
  const j = unpackJourney(params.j);
  if (!j) {
    return (
      <View style={{ flex: 1 }}>
        <ColorHeader title={t.trip} />
        <EmptyState icon="map-marker-off-outline" text={t.noResults} />
      </View>
    );
  }

  const [first, second] = j.legs;
  const last = j.legs[j.legs.length - 1];
  const day = params.day ? Number(params.day) : now.day;
  const d = dateParts(day);
  const away = j.dep + Math.max(0, first.delayMinutes ?? 0) - now.min;
  const status = day !== now.day ? t.leavesOn(`${t.weekdays[d.weekday]} ${d.date}.${d.month}.`)
    : away >= 0 ? t.leavesIn(t.inMin(away)) : t.leftAt(fmtTime(j.dep));
  const risk = changeAtRisk(j);

  return (
    <View style={{ flex: 1 }}>
      <ColorHeader title={fmtDuration(j.arr - j.dep)}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <EndPoint time={j.dep} name={first.fromName} />
          <Icon name="arrow-right" size={22} color="#FFFFFF" />
          <EndPoint time={j.arr} name={last.toName} right />
        </View>
        <View style={[styles.status, { backgroundColor: c.field }]}>
          <Icon name="clock-outline" size={16} color={c.muted} />
          <Text numberOfLines={1} style={{ flex: 1, fontFamily: font.uiBold, fontSize: 14, color: c.text }}>{status}</Text>
        </View>
      </ColorHeader>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Leg leg={first} day={day} />
        {second && (
          <>
            {/* the change */}
            <View style={styles.change}>
              <View style={styles.dots}>
                {[0, 1, 2, 3, 4].map((i) => <View key={i} style={[styles.dot, { backgroundColor: risk ? c.delay : c.faint }]} />)}
              </View>
              <Icon name={j.walkMin > 0 ? 'walk' : 'transit-transfer'} size={24} color={risk ? c.delay : c.link} />
              <View style={{ flex: 1 }}>
                <T bold style={{ fontSize: 15 }}>
                  {j.walkMin > 0 ? t.walkTo(second.fromName, j.walkMin) : t.changeAt(second.fromName)}
                </T>
                <T style={{ fontSize: 14, color: risk ? c.delay : c.muted }}>
                  {risk ? t.changeRisk : t.changeTime(changeTime(j))}
                </T>
              </View>
            </View>
            <Leg leg={second} day={day} />
          </>
        )}
        <BottomSpace />
      </ScrollView>
    </View>
  );
}

/** Big time with the stop name underneath. */
function EndPoint({ time, name, right }: { time: number; name: string; right?: boolean }) {
  const align = right ? 'right' : 'left';
  return (
    <View style={{ flex: 1 }}>
      <Mono bold style={{ fontSize: 30, color: '#FFFFFF', textAlign: align }}>{fmtTime(time)}</Mono>
      <T bold numberOfLines={1} style={{ fontSize: 15, color: '#FFFFFF', textAlign: align }}>{name}</T>
    </View>
  );
}

/** One ride: where and when you get on and off. */
function Leg({ leg, day }: { leg: Connection; day: number }) {
  const c = useTheme();
  const { t } = useI18n();
  const col = modeColor(c, leg.mode);
  const stops = provider.getTrip(leg.tripRef)?.stops ?? [];
  const from = stops.findIndex((s) => s.name === leg.fromName && s.dep === leg.dep);
  const to = stops.findIndex((s, i) => i > from && s.name === leg.toName);
  const end = (time: number, name: string, delay = 0) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Mono bold style={{ fontSize: 18, width: 54 }}>{fmtTime(time)}</Mono>
      <View style={[styles.stopDot, { borderColor: col, backgroundColor: c.card }]} />
      <T bold numberOfLines={1} style={{ flex: 1, fontSize: 17 }}>{name}</T>
      {delay > 0 && <Text style={{ fontFamily: font.uiBold, fontSize: 13, color: c.delay }}>{t.delayed(delay)}</Text>}
    </View>
  );
  return (
    <Card
      accent={col}
      style={{ flexDirection: 'column', alignItems: 'stretch', gap: 0, paddingLeft: 19 }}
      onPress={() => router.push({
        pathname: '/trip',
        params: { ref: leg.tripRef, highlight: leg.fromName, until: leg.toName, day: String(day), delay: String(leg.delayMinutes ?? 0) },
      })}
    >
      {end(leg.dep, leg.fromName, leg.delayMinutes)}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ width: 54 }} />
        <View style={{ width: 16, alignItems: 'center' }}><View style={{ flex: 1, width: 4, backgroundColor: col }} /></View>
        <View style={{ flex: 1, paddingVertical: 12, gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <ModeIcon mode={leg.mode} size={26} />
            <LineBadge mode={leg.mode} line={leg.line} />
          </View>
          <T numberOfLines={1} style={{ fontSize: 14, color: c.muted }}>{leg.routeName}</T>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <T style={{ flex: 1, fontSize: 14, color: c.muted }}>
              {fmtDuration(leg.arr - leg.dep)}{to > from ? ` · ${t.stopCount(to - from + 1)}` : ''}
            </T>
            <Icon name="chevron-right" size={20} color={c.faint} />
          </View>
        </View>
      </View>
      {end(leg.arr, leg.toName)}
    </Card>
  );
}

const styles = StyleSheet.create({
  status: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: 999, paddingHorizontal: 14, height: 38,
  },
  stopDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 4 },
  change: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingLeft: 19 },
  dots: { width: 54, alignItems: 'center', gap: 4 },
  dot: { width: 4, height: 4, borderRadius: 2 },
});
