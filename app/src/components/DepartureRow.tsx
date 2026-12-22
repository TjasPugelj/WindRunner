// One departure: time (+delay), line, destination, operator, countdown.
import { View } from 'react-native';
import type { Departure } from '../data/types';
import { useI18n } from '../lib/i18n';
import { modeColor, useTheme } from '../lib/theme';
import { Card, Countdown, LineBadge, ModeIcon, Mono, T, TimeWithDelay } from './ui';

/** `minutesAway` = minutes until departure, or null when not looking at today. */
export function DepartureRow({ dep, minutesAway, onPress }: { dep: Departure; minutesAway: number | null; onPress: () => void }) {
  const c = useTheme();
  const { t } = useI18n();
  const soon = minutesAway !== null && minutesAway >= 0 && minutesAway < 60;
  // minutesAway already includes the delay (see stop.tsx)
  return (
    <Card onPress={onPress} accent={modeColor(c, dep.mode)} style={{ paddingLeft: 17 }}>
      <TimeWithDelay time={dep.time} delayMinutes={dep.delayMinutes} size={22} />
      <ModeIcon mode={dep.mode} size={30} />
      <View style={{ flex: 1, gap: 4 }}>
        <T bold style={{ fontSize: 16 }} numberOfLines={1}>{dep.headsign}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <LineBadge mode={dep.mode} line={dep.line} />
          <Mono style={{ color: c.faint, fontSize: 12 }} numberOfLines={1}>{dep.operator}</Mono>
        </View>
      </View>
      {soon && <Countdown minutes={minutesAway!} label={t.inMin(minutesAway!)} size={13} />}
    </Card>
  );
}
