// Home-screen card for a saved route A -> B:
//   big:   next connection + "in 12 min"
//   small: the one after that
// Tap = open the full connection list. Long-press = pick up to move or delete (see index.tsx).
import { memo, useEffect, useState } from 'react';
import { View } from 'react-native';
import { provider } from '../data/provider';
import type { Connection, Journey, Transfers } from '../data/types';
import { routeKey, type FavRoute } from '../lib/favourites';
import { tooLate } from '../lib/geo';
import { changeAtRisk } from '../lib/journey';
import { useTimesTo } from '../lib/location';
import { useSettings } from '../lib/settings';
import { useI18n } from '../lib/i18n';
import { fmtTime, type When } from '../lib/time';
import { modeColor, radius, useTheme } from '../lib/theme';
import { useLiveVersion } from '../lib/useLiveVersion';
import { LeaveBy } from './StationTime';
import { Countdown, Icon, LineBadge, ModeIcon, Mono, T, Ticket } from './ui';

/** A journey plus how many minutes until it leaves (works across midnight). */
type Upcoming = { trip: Journey; conn: Connection; minutesAway: number; tomorrow: boolean };

/** The next `count` journeys on `day`. Without `transfers`, a change only fills in after the last direct ride of the day. */
async function journeysOn(route: FavRoute, day: number, fromMin: number, count: number, transfers: boolean): Promise<Journey[]> {
  const find = (from: number, how: Transfers) =>
    provider.findJourneys(route.from, route.to, day, from, { modes: route.mode && [route.mode], limit: count, transfers: how });
  const list = await find(fromMin, transfers ? 'on' : 'auto');
  if (transfers || list.length >= count) return list;
  const last = list[list.length - 1];
  return [...list, ...await find(last ? last.dep + 1 : fromMin, 'on')].slice(0, count);
}

/** The next `count` journeys from now: today first, then tomorrow if needed. `conn` is the first ride. */
async function nextConnections(route: FavRoute, now: When, count: number, transfers: boolean): Promise<Upcoming[]> {
  const today = await journeysOn(route, now.day, now.min, count, transfers);
  const late = (c: Connection) => Math.max(0, c.delayMinutes ?? 0);
  const out: Upcoming[] = today.map((trip) => ({
    trip, conn: trip.legs[0], minutesAway: trip.dep + late(trip.legs[0]) - now.min, tomorrow: false,
  }));
  if (out.length < count) {
    // Not enough left today: look at tomorrow (only trips starting after midnight, to avoid duplicates).
    const tmr = await journeysOn(route, now.day + 1, 0, count, transfers);
    for (const trip of tmr) {
      const conn = trip.legs[0];
      if (out.length >= count) break;
      const minutesAway = 1440 - now.min + conn.dep;
      if (out.some((u) => u.minutesAway === minutesAway && u.conn.line === conn.line)) continue;
      out.push({ trip, conn, minutesAway, tomorrow: true });
    }
  }
  return out;
}

/** Does this search cover more than one station on either side? Then results must say which one is meant. */
export const severalStations = ({ from, to }: FavRoute) =>
  [from, to].some((id) => (provider.getStop(id)?.includes.length ?? 0) > 0);

type RouteCardProps = {
  route: FavRoute; now: When;
  /** `withChange`: the card is showing a journey with a change, so the full list should too. */
  onPress?: (withChange: boolean) => void;
  /** Used on the home screen to pick the card up for reordering. */
  onLongPress?: () => void;
  /** Place in the list; the two callbacks may only depend on this and on `route`. */
  index?: number;
  /** Stretch to at least this height (home screen: two cards fill the screen). */
  height?: number;
  /** Tighter spacing for small phones. */
  compact?: boolean;
};

/** Memoised (ignoring the callbacks, see `index`), so dragging one card doesn't redraw all of them on the way. */
export const RouteCard = memo(RouteCardView, (a, b) =>
  routeKey(a.route) === routeKey(b.route) && a.route.transfers === b.route.transfers && a.now === b.now && a.index === b.index
  && a.height === b.height && a.compact === b.compact);

function RouteCardView({ route, now, onPress, onLongPress, height, compact }: RouteCardProps) {
  const c = useTheme();
  const { t } = useI18n();
  const live = useLiveVersion(); // goes up when delays arrive
  const settings = useSettings();
  const transfers = route.transfers ?? settings.transfers;
  const [next, setNext] = useState<Upcoming[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    nextConnections(route, now, 2, transfers).then((r) => { if (!cancelled) setNext(r); });
    return () => { cancelled = true; };
  }, [route, now, live, transfers]);

  // "in 12 min" today, "tomorrow at 05:30" for tomorrow's trips
  const when = (u: Upcoming) => (u.tomorrow ? t.tomorrowAt(fmtTime(u.conn.dep)) : t.inMin(u.minutesAway));
  const [first, second] = next ?? [];
  // from where you are to the station the next ride leaves from
  const station = first?.conn.fromName;
  const time = useTimesTo(station ? [station] : []).get(station ?? '') ?? null;

  const col = first ? modeColor(c, first.conn.mode) : route.mode ? modeColor(c, route.mode) : c.lineHi;
  const roomy = (height ?? 0) >= 235; // tall phone: use the extra room for bigger type instead of empty space
  const titleSize = roomy ? 23 : 21;
  return (
    <Ticket
      onPress={onPress && (() => onPress(!!next?.some((u) => u.trip.legs.length > 1)))}
      onLongPress={onLongPress}
      height={height}
      compact={compact}
      top={
        <>
          {/* coloured band on top + "Celje → Šentjur" */}
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 40, borderTopLeftRadius: radius + 4, borderTopRightRadius: radius + 4, overflow: 'hidden' }}>
            <View style={{ height: 7, backgroundColor: col }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: compact ? 0 : 4 }}>
            <T bold style={{ fontSize: titleSize, flexShrink: 1 }} numberOfLines={1}>{route.from}</T>
            <Icon name="arrow-right" size={20} color={c.faint} />
            <T bold style={{ fontSize: titleSize, flexShrink: 1 }} numberOfLines={1}>{route.to}</T>
          </View>

          {next && !first && <T style={{ color: c.muted, fontSize: 14 }}>
            {route.mode === 'train' ? t.noUpcomingTrain : route.mode === 'bus' ? t.noUpcomingBus : t.noUpcoming}
          </T>}

          {first && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <ModeIcon mode={first.conn.mode} size={roomy ? 50 : 38} />
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                  <Mono bold style={{ fontSize: roomy ? 40 : compact ? 26 : 30 }}>{fmtTime(first.conn.dep)}</Mono>
                  {!!first.conn.delayMinutes && first.conn.delayMinutes > 0 && (
                    <Mono bold style={{ fontSize: 14, color: c.delay }}>+{first.conn.delayMinutes}</Mono>
                  )}
                </View>
                <Mono style={{ fontSize: roomy ? 15 : 13, color: c.muted }}>→ {fmtTime(first.trip.arr)}</Mono>
              </View>
              <View style={{ flex: 1, alignItems: 'flex-end', gap: 6 }}>
                {first.tomorrow
                  ? <Mono style={{ color: c.muted, fontSize: 13 }}>{when(first)}</Mono>
                  : <Countdown minutes={first.minutesAway} label={when(first)} tooLate={tooLate(time, first.minutesAway)} />}
                {!first.tomorrow && <LeaveBy time={time} now={now.min} minutesAway={first.minutesAway} />}
              </View>
            </View>
          )}
          {first && (first.trip.legs.length > 1
            ? <ChangeName journey={first.trip} />
            : <VehicleName conn={first.conn} stations={severalStations(route)} />)}
        </>
      }
      stub={second ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T style={{ fontSize: 13, color: c.faint }}>{t.then}</T>
          <Icon name={second.conn.mode === 'train' ? 'train' : 'bus'} size={16} color={modeColor(c, second.conn.mode)} />
          <Mono bold style={{ fontSize: 14 }}>{fmtTime(second.conn.dep)}</Mono>
          {!!second.conn.delayMinutes && second.conn.delayMinutes > 0 && (
            <Mono bold style={{ fontSize: 13, color: c.delay }}>+{second.conn.delayMinutes}</Mono>
          )}
          {/* always one line, so every card stays the same height */}
          <T numberOfLines={1} style={{ flex: 1, fontSize: 13, color: c.muted }}>{second.trip.legs.map((l) => l.line).join(' + ')}</T>
          <T numberOfLines={1} style={{ flexShrink: 0, fontSize: 13, color: c.muted }}>{when(second)}</T>
        </View>
      ) : undefined}
    />
  );
}

/**
 * Line number + route name, e.g. [Ž311] Jesenice - Ljubljana. With `stations` (one of the towns has several)
 * it says where you get on and off instead, e.g. [N0681] Celje AP → Maribor AP
 */
export function VehicleName({ conn, stations }: { conn: Connection; stations?: boolean }) {
  const c = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <LineBadge mode={conn.mode} line={conn.line} />
      <T style={{ flex: 1, fontSize: 14, color: c.muted }} numberOfLines={1}>
        {stations ? `${conn.fromName} → ${conn.toName}` : conn.routeName}
      </T>
    </View>
  );
}

/** Both line numbers and where to change, e.g. [Ž2925] › [Ž414] Zidani Most. Red when a delay endangers the change. */
export function ChangeName({ journey }: { journey: Journey }) {
  const c = useTheme();
  const { t } = useI18n();
  const [first, second] = journey.legs;
  const risk = changeAtRisk(journey);
  return (
    <View accessible accessibilityLabel={`${first.line}, ${t.changeAt(second.fromName)}, ${second.line}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <LineBadge mode={first.mode} line={first.line} />
      <Icon name="chevron-right" size={16} color={c.faint} />
      <LineBadge mode={second.mode} line={second.line} />
      <View style={{ marginLeft: 4 }}><Icon name={risk ? 'alert-circle' : 'transit-transfer'} size={16} color={risk ? c.delay : c.muted} /></View>
      <T style={{ flex: 1, fontSize: 14, color: risk ? c.delay : c.muted }} numberOfLines={1}>{second.fromName}</T>
    </View>
  );
}
