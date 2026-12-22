// Small reusable UI pieces – the colourful WindRunner style lives here.
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import type { Mode } from '../data/types';
import { useI18n } from '../lib/i18n';
import { fmtTime } from '../lib/time';
import { font, modeColor, onModeColor, radius, useTheme } from '../lib/theme';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Icon from the Material Community set. */
export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const c = useTheme();
  return <MaterialCommunityIcons name={name} size={size} color={color ?? c.text} />;
}

/** Train/bus icon in a filled circle of the mode colour. */
export function ModeIcon({ mode, size = 34 }: { mode: Mode; size?: number }) {
  const c = useTheme();
  const { t } = useI18n();
  return (
    <View
      accessible
      accessibilityLabel={t[mode]}
      style={{
        width: size, height: size, borderRadius: size / 2, backgroundColor: modeColor(c, mode),
        alignItems: 'center', justifyContent: 'center',
      }}
    >
      <MaterialCommunityIcons name={mode === 'train' ? 'train' : 'bus'} size={size * 0.58} color={onModeColor(mode)} />
    </View>
  );
}

/** Text for times and numbers: bold-ish, digits all the same width so columns line up. */
export function Mono({ children, style, bold, numberOfLines }: {
  children: ReactNode; style?: StyleProp<TextStyle>; bold?: boolean; numberOfLines?: number;
}) {
  const c = useTheme();
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[{ fontFamily: bold ? font.monoBold : font.mono, color: c.text, fontVariant: ['tabular-nums'] }, style]}
    >
      {children}
    </Text>
  );
}

/** Normal UI text. */
export function T({ children, style, bold, numberOfLines }: {
  children: ReactNode; style?: StyleProp<TextStyle>; bold?: boolean; numberOfLines?: number;
}) {
  const c = useTheme();
  return (
    <Text numberOfLines={numberOfLines} style={[{ fontFamily: bold ? font.uiBold : font.ui, color: c.text, fontSize: 16 }, style]}>
      {children}
    </Text>
  );
}

export type ModeFilterValue = 'all' | Mode;
/** Turns the filter value into the `modes` option the provider expects. */
export const modesFor = (f: ModeFilterValue): Mode[] | undefined => (f === 'all' ? undefined : [f]);

/** Pill buttons: All / Train / Bus. The selected one is filled with its colour. */
export function ModeFilter({ value, onChange, allLabel }: {
  value: ModeFilterValue; onChange: (v: ModeFilterValue) => void;
  /** Other text for the first pill, instead of "All". */
  allLabel?: string;
}) {
  const c = useTheme();
  const { t } = useI18n();
  const opts: [ModeFilterValue, string, IconName | null, string][] = [
    ['all', allLabel ?? t.all, null, c.primary],
    ['train', t.train, 'train', c.train],
    ['bus', t.bus, 'bus', c.bus],
  ];
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {opts.map(([v, label, icon, col]) => {
        const on = v === value;
        const onCol = v === 'bus' ? onModeColor('bus') : '#FFFFFF';
        return (
          <Pressable
            key={v}
            onPress={() => onChange(v)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[styles.pill, on ? { backgroundColor: col, borderColor: col } : { backgroundColor: c.card, borderColor: c.line }]}
          >
            {icon && <MaterialCommunityIcons name={icon} size={16} color={on ? onCol : col} />}
            <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: on ? onCol : c.muted }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** On/off pill that sits next to the mode filter, e.g. "Transfers". */
export function TogglePill({ on, label, icon, onPress }: { on: boolean; label: string; icon: IconName; onPress: () => void }) {
  const c = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={[styles.pill, on ? { backgroundColor: c.primary, borderColor: c.primary } : { backgroundColor: c.card, borderColor: c.line }]}
    >
      <MaterialCommunityIcons name={on ? 'check' : icon} size={16} color={on ? '#FFFFFF' : c.link} />
      <Text style={{ fontFamily: font.uiBold, fontSize: 14, color: on ? '#FFFFFF' : c.muted }}>{label}</Text>
    </Pressable>
  );
}

/** Scheduled time in big digits; if delayed, a red "+4 min" under it. */
export function TimeWithDelay({ time, delayMinutes, size = 24, color }: {
  time: number; delayMinutes?: number; size?: number; color?: string;
}) {
  const c = useTheme();
  const late = delayMinutes !== undefined && delayMinutes > 0;
  return (
    <View style={{ minWidth: size * 2.7 }}>
      <Mono bold style={{ fontSize: size, color: color ?? c.text }}>{fmtTime(time)}</Mono>
      {late && <Mono bold style={{ color: c.delay, fontSize: 13, lineHeight: 14, marginTop: -3 }}>+{delayMinutes} min</Mono>}
    </View>
  );
}

/** Line number in a filled rounded tag of the mode colour, e.g. "N0084". */
export function LineBadge({ mode, line }: { mode: Mode; line: string }) {
  const c = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: modeColor(c, mode) }]}>
      <Text style={{ color: onModeColor(mode), fontFamily: font.uiBold, fontSize: 12 }}>{line}</Text>
    </View>
  );
}

/** White rounded card with a soft shadow. `accent` = coloured stripe on the left edge. */
export function Card({ children, onPress, onLongPress, style, accent }: {
  children: ReactNode; onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>; accent?: string;
}) {
  const c = useTheme();
  return (
    <Pressable
      disabled={!onPress && !onLongPress}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? c.cardHi : c.card, transform: [{ scale: pressed ? 0.985 : 1 }] },
        style,
      ]}
    >
      {accent && <View style={[styles.rail, { backgroundColor: accent }]} />}
      {children}
    </Pressable>
  );
}

/**
 * A ticket: coloured (or white) card with two half-circle notches cut out of the sides and a
 * dashed "perforation" line between the top part and the stub. The notches are circles in the
 * screen background colour, so it looks torn from a ticket roll.
 */
export function Ticket({ top, stub, color, onPress, onLongPress, style, height, compact }: {
  top: ReactNode; stub?: ReactNode; color?: string; onPress?: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>;
  /** At least this high; extra room is spread over the top part. */
  height?: number;
  compact?: boolean;
}) {
  const c = useTheme();
  const bg = color ?? c.card;
  const dash = color ? 'rgba(255,255,255,0.45)' : c.lineHi;
  return (
    <Pressable
      disabled={!onPress && !onLongPress}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350} // picks a card up to move it; the default 500 ms feels slow
      style={({ pressed }) => [styles.ticket, { backgroundColor: bg }, shadow, !!height && { minHeight: height }, pressed && { transform: [{ scale: 0.985 }] }, style]}
    >
      <View style={[{ paddingHorizontal: 16, paddingVertical: 16, gap: 10 }, compact && { paddingTop: 11, paddingBottom: 5, gap: 3 }, !!height && { flexGrow: 1, justifyContent: 'space-between' }]}>{top}</View>
      {stub && (
        <View>
          <View style={[styles.notch, { left: -11, backgroundColor: c.bg }]} />
          <View style={[styles.perforation, { borderColor: dash }]} />
          <View style={[styles.notch, { right: -11, backgroundColor: c.bg }]} />
          <View style={{ paddingHorizontal: 16, paddingVertical: compact ? 5 : 12 }}>{stub}</View>
        </View>
      )}
    </Pressable>
  );
}

/**
 * A gust of wind: a short streak that glides to the right and fades. With randomLength every gust
 * travels a different, random distance (and takes correspondingly long).
 */
export function WindStreak({ width, delay = 0, color, thickness = 5, randomLength = false }: {
  width: number; delay?: number; color: string; thickness?: number; randomLength?: boolean;
}) {
  const [v] = useState(() => new Animated.Value(0));
  const [gust, setGust] = useState(() => ({ dist: 100, n: 0 }));
  useEffect(() => {
    if (!randomLength) {
      const loop = Animated.loop(Animated.sequence([
        Animated.timing(v, { toValue: 1, delay, duration: 1600, isInteraction: false, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, delay: 900, duration: 0, isInteraction: false, useNativeDriver: true }),
      ]));
      loop.start();
      return () => loop.stop();
    }
    // one gust, then pick a new distance (50..200 px, short ones more likely: average ~100) and go again
    v.setValue(0);
    const anim = Animated.timing(v, {
      toValue: 1, delay: gust.n === 0 ? delay : 900, duration: 500 + gust.dist * 12, isInteraction: false, useNativeDriver: true,
    });
    anim.start(({ finished }) => { if (finished) setGust((g) => ({ dist: 50 + Math.random() ** 2 * 150, n: g.n + 1 })); });
    return () => anim.stop();
  }, [v, delay, randomLength, gust]);

  return (
    <Animated.View
      style={{
        width, height: thickness, borderRadius: thickness, backgroundColor: color,
        opacity: v.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 1, 1, 0] }),
        transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [-40, -40 + gust.dist] }) }],
      }}
    />
  );
}

/** Section heading, e.g. "My routes". */
export function SectionTitle({ children }: { children: ReactNode }) {
  const c = useTheme();
  return <Text style={{ fontFamily: font.uiBold, fontSize: 19, color: c.text }}>{children}</Text>;
}

export function EmptyText({ children }: { children: ReactNode }) {
  const c = useTheme();
  return <Text style={{ color: c.muted, textAlign: 'center', marginTop: 32, fontSize: 15, fontFamily: font.ui }}>{children}</Text>;
}

/** Friendly "nothing here" block: icon in a soft circle, title, one line of help, optional button. */
export function EmptyState({ icon, title, text, children }: { icon: IconName; title?: string; text: string; children?: ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 10, paddingVertical: 28, paddingHorizontal: 24 }}>
      <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={36} color={c.link} />
      </View>
      {title && <T bold style={{ fontSize: 18, textAlign: 'center' }}>{title}</T>}
      <T style={{ fontSize: 15, lineHeight: 21, color: c.muted, textAlign: 'center' }}>{text}</T>
      {children}
    </View>
  );
}

/** "in 12 min" in a coloured pill, with a pulsing dot when it's leaving soon. */
export function Countdown({ minutes, label, size = 14, onColor, tooLate }: {
  minutes: number; label: string; size?: number; onColor?: boolean;
  /** You can't get to the station in time any more: red, with a walking figure. */
  tooLate?: boolean;
}) {
  const c = useTheme();
  const soon = minutes <= 10 && !tooLate;
  const fg = tooLate ? c.delay : onColor ? '#FFFFFF' : soon ? '#FFFFFF' : c.link;
  const bg = tooLate ? c.delaySoft : onColor ? 'rgba(255,255,255,0.22)' : soon ? c.primary : c.primarySoft;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      {soon && <Pulse color={fg} size={7} />}
      {tooLate && <MaterialCommunityIcons name="walk" size={size + 1} color={fg} />}
      <Text style={{ color: fg, fontSize: size, fontFamily: font.uiBold }}>{label}</Text>
    </View>
  );
}

/** Small dot that breathes – "leaving soon". */
export function Pulse({ color, size = 7 }: { color: string; size?: number }) {
  const [v] = useState(() => new Animated.Value(0.35));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 700, isInteraction: false, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.35, duration: 700, isInteraction: false, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: v }} />;
}

/** Big rounded action button. */
export function Button({ label, icon, onPress, disabled, color, soft }: {
  label: string; icon?: IconName; onPress: () => void; disabled?: boolean; color?: string;
  /** Pale background with coloured text, for the less important of two buttons. */
  soft?: boolean;
}) {
  const c = useTheme();
  const textColor = soft ? c.link : '#FFFFFF';
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: color ?? (soft ? c.primarySoft : c.primary) },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.85 },
      ]}
    >
      {icon && <MaterialCommunityIcons name={icon} size={20} color={textColor} />}
      <Text style={{ color: textColor, fontFamily: font.uiBold, fontSize: 17 }}>{label}</Text>
    </Pressable>
  );
}

/** Soft drop shadow for cards (iOS shadow + Android elevation). */
export const shadow: ViewStyle = {
  shadowColor: '#1B2559', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 2,
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1,
  },
  badge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius, ...shadow },
  rail: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 5, borderTopLeftRadius: radius, borderBottomLeftRadius: radius },
  ticket: { borderRadius: radius + 4 },
  notch: { position: 'absolute', top: -11, width: 22, height: 22, borderRadius: 11, zIndex: 1 },
  perforation: { marginHorizontal: 18, borderTopWidth: 2, borderStyle: 'dashed' },
  button: {
    flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 15, paddingHorizontal: 22, borderRadius: radius,
  },
});
