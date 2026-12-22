// "How long to the station" from where you are. Both versions sit in space that is always there,
// so nothing on the screen jumps when the location arrives; they just fade in.
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, View, type StyleProp, type ViewStyle } from 'react-native';
import { isNearby, tooLate, type TimeTo } from '../lib/geo';
import { useI18n, type Strings } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { fmtDuration, fmtTime } from '../lib/time';
import { Icon, T, type IconName } from './ui';

const ICON: Record<TimeTo['by'], IconName> = { here: 'map-marker-check', walk: 'walk', car: 'car' };
/** Short, next to the icon. */
const short = (t: Strings, time: TimeTo) =>
  (time.by === 'here' ? t.youAreHere : `${time.by === 'car' ? '~' : ''}${fmtDuration(time.min)}`);
/** In full, for screen readers. */
const spoken = (t: Strings, time: TimeTo) =>
  (time.by === 'here' ? t.youAreHere : time.by === 'walk' ? t.onFoot(fmtDuration(time.min)) : t.byCar(fmtDuration(time.min)));

function FadeIn({ children, style, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; label: string }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 260, isInteraction: false, useNativeDriver: true }).start(); }, [v]);
  return <Animated.View accessible accessibilityLabel={label} style={[style, { opacity: v }]}>{children}</Animated.View>;
}

/** On a route card, under the countdown: "12 min · leave by 16:03". `minutesAway` = until the ride leaves. */
export function LeaveBy({ time, now, minutesAway }: { time: TimeTo | null; now: number; minutesAway: number }) {
  const c = useTheme();
  const { t } = useI18n();
  if (!time || !isNearby(time)) return null;
  const late = tooLate(time, minutesAway);
  const leave = now + minutesAway - time.min;
  const advice = late ? t.tooLate : time.min > 0 && leave < 1440 ? t.leaveBy(fmtTime(leave)) : '';
  return (
    <FadeIn label={[spoken(t, time), advice].filter(Boolean).join(', ')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon name={ICON[time.by]} size={15} color={late ? c.delay : c.link} />
      <T numberOfLines={1} style={{ fontSize: 13, color: late ? c.delay : c.muted }}>
        {[short(t, time), advice].filter(Boolean).join(' · ')}
      </T>
    </FadeIn>
  );
}

/** In the From field, next to its label: the time to each station the rides leave from, nearest first. */
export function StationTimes({ times }: { times: Map<string, TimeTo | null> }) {
  const c = useTheme();
  const { t } = useI18n();
  const known = [...times].flatMap(([name, time]) => (time ? [{ name, time }] : [])).sort((a, b) => a.time.km - b.time.km).slice(0, 2);
  if (!known.length) return null;
  return (
    <FadeIn label={known.map(({ name, time }) => `${name}: ${spoken(t, time)}`).join(', ')} style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
      {known.map(({ name, time }) => (
        <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1 }}>
          <Icon name={ICON[time.by]} size={14} color={c.link} />
          {known.length > 1 && <T numberOfLines={1} style={{ fontSize: 12, lineHeight: 16, color: c.muted, flexShrink: 1 }}>{name}</T>}
          <T bold style={{ fontSize: 12, lineHeight: 16, color: c.link, flexShrink: 0 }}>{short(t, time)}</T>
        </View>
      ))}
    </FadeIn>
  );
}
