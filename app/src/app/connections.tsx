// Connection search A -> B: direct rides, and journeys with one change when "Transfers" is on.
// That button follows the default from Settings, and turns itself on when there is no direct ride that day.
//
// Top: a blue "Where to?" panel in the same style as the home-screen block. Opened from that block
// (rect param = where the block sits) the panel GROWS out of it: this screen is transparent, so it
// plays the whole animation itself on top of the home screen – no hand-over between two screens. You type straight
// into the fields; matching stops appear underneath. After picking From, the cursor jumps to To.
//
// Below: ALL of today's connections, scrolled to "now", past ones greyed out.
//   /connections                         -> empty, keyboard opens in From
//   /connections?focus=from|to&rect=x,y,w,h -> grow from the block, keyboard opens in that field
//   /connections?from=<id>&to=<id>       -> pre-filled (home-screen route cards), no keyboard;
//                &mode=train|bus            starts with that filter on
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, Easing, FlatList, PanResponder, Keyboard, PixelRatio, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChangeName, severalStations, VehicleName } from '../components/RouteCard';
import { DayPicker } from '../components/DayPicker';
import { FromToStrip } from '../components/FromToStrip';
import { StationTimes } from '../components/StationTime';
import { StopRow, StopShortcuts } from '../components/StopSearch';
import { Button, Card, Countdown, EmptyState, Icon, ModeFilter, ModeIcon, modesFor, Mono, T, TimeWithDelay, TogglePill, type ModeFilterValue } from '../components/ui';
import { WHERE_PANEL_BODY, WHERE_PANEL_RADIUS, WhereDecor } from '../components/WhereDecor';
import { BottomSpace, StatusBar } from '../components/ScreenEdges';
import { provider } from '../data/provider';
import type { Journey, Stop, Transfers } from '../data/types';
import { routeKey, useFavourites, type FavRoute } from '../lib/favourites';
import { tooLate } from '../lib/geo';
import { hapticTap } from '../lib/haptics';
import { useI18n } from '../lib/i18n';
import { packJourney } from '../lib/journey';
import { useLocation, useTimesTo } from '../lib/location';
import { useSettings } from '../lib/settings';
import { fmtDuration } from '../lib/time';
import { font, modeColor, radius, useTheme } from '../lib/theme';
import { useLiveVersion } from '../lib/useLiveVersion';
import { useNow } from '../lib/useNow';

type Field = 'from' | 'to';
/** The bit of the navigation object we use: hold the back navigation until the shrink animation is done. */
type BackNavigation = {
  addListener(event: 'beforeRemove', cb: (e: { preventDefault(): void; data: { action: object } }) => void): () => void;
  dispatch(action: object): void;
};

// Every result row has the same height, so the list can jump straight to "now" without having to
// draw all the rows before it first. Grows with the phone's text size setting.
const TEXT_SCALE = Math.max(1, PixelRatio.getFontScale());
const ROW_H = Math.round(96 * TEXT_SCALE);
const FILTER_H = Math.round(38 * TEXT_SCALE);
const GAP = 8;
const PAD = 16;
const LIST_TOP = 4;
const rowLayout = (_: unknown, index: number) => ({
  length: ROW_H + GAP, offset: LIST_TOP + index * (ROW_H + GAP), index,
});

export default function ConnectionsScreen() {
  const c = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ from?: string; to?: string; focus?: Field; rect?: string; compact?: string; mode?: string; transfers?: string }>();
  const navigation = useNavigation() as unknown as BackNavigation;
  const { width: W } = useWindowDimensions();
  const H = insets.top + WHERE_PANEL_BODY;
  // Where the home block sits on screen, if we were opened from it.
  const [rect] = useState(() => {
    const n = (params.rect ?? '').split(',').map(Number);
    return n.length === 4 && n.every(Number.isFinite) ? { x: n[0], y: n[1], w: n[2], h: n[3] } : null;
  });
  const { routes, addRoute, removeRoute, addRecent } = useFavourites();
  const now = useNow();
  const live = useLiveVersion(); // goes up when delays arrive

  const [from, setFrom] = useState<Stop | null>(() => (params.from ? provider.getStop(params.from) ?? null : null));
  const [to, setTo] = useState<Stop | null>(() => (params.to ? provider.getStop(params.to) ?? null : null));
  const [filter, setFilter] = useState<ModeFilterValue>(() => (params.mode === 'train' || params.mode === 'bus' ? params.mode : 'all'));
  // What the star saves is what you see: with the Train filter on, the card shows only trains.
  const shownRoute: FavRoute | null = from && to ? { from: from.id, to: to.id, ...(filter !== 'all' && { mode: filter }) } : null;
  const savedRoute = shownRoute && routes.find((r) => routeKey(r) === routeKey(shownRoute));
  // Transfers button: null = not touched for this search, so the saved route, Settings or auto-on decides.
  const { transfers: transfersDefault } = useSettings();
  const pairKey = `${from?.id}|${to?.id}`;
  const [transfersPick, setTransfersPick] = useState<{ pair: string; on: boolean } | null>(null);
  const picked = transfersPick?.pair === pairKey ? transfersPick.on : null;
  const cardHadChange = params.transfers === '1' && pairKey === `${params.from}|${params.to}`; // opened from a card with a change on it
  const transfers: Transfers = (picked ?? (cardHadChange || (savedRoute?.transfers ?? transfersDefault))) ? 'on' : picked === false ? 'off' : 'auto';
  const pickTransfers = (on: boolean) => {
    setTransfersPick({ pair: pairKey, on });
    if (savedRoute) addRoute({ ...savedRoute, transfers: on }); // its card on the home screen follows
  };
  // Travel day: today by default (follows midnight), or Tomorrow / a calendar date once picked.
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const day = pickedDay ?? now.day;
  const isToday = day === now.day;
  const goToDay = (d: number) => setPickedDay(d === now.day ? null : d);

  // ---- swipe the results sideways to change the day ----
  const { width: screenW } = useWindowDimensions();
  const [slide] = useState(() => new Animated.Value(0)); // follows the finger while dragging
  // The day switch is ONE native animation (swap 0 -> 1) that JS can't interrupt: slide out, stay hidden
  // a moment, come back in from the other side. dir (+1 / -1) flips it. The list re-renders for the new
  // day in the background meanwhile.
  const [swapAnim] = useState(() => {
    const swap = new Animated.Value(0);
    const dir = new Animated.Value(1);
    const base = swap.interpolate({
      inputRange: [0, 0.28, 0.2801, 0.55, 0.75, 1],
      outputRange: [0, -screenW, screenW * 0.6, screenW * 0.05, 0, 0],
    });
    return {
      swap, dir,
      x: Animated.add(slide, Animated.multiply(dir, base)),
      opacity: swap.interpolate({ inputRange: [0, 0.18, 0.28, 0.42, 0.6, 1], outputRange: [1, 1, 0, 0, 1, 1] }),
    };
  });
  const today = now.day;
  const swipe = useMemo(() => PanResponder.create({
    // only take over clearly horizontal drags; vertical ones stay with the list's scrolling
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderMove: (_, g) => {
      // can't go before today: resist when pulling that way
      slide.setValue(g.dx > 0 && day <= today ? g.dx * 0.25 : g.dx);
    },
    onPanResponderRelease: (_, g) => {
      const d = day;
      const td = today;
      const dir = g.dx < -70 || g.vx < -0.5 ? 1 : g.dx > 70 || g.vx > 0.5 ? -1 : 0; // +1 = next day
      if (dir === 0 || (dir === -1 && d <= td)) {
        Animated.spring(slide, { toValue: 0, useNativeDriver: true }).start();
        return;
      }
      swapAnim.dir.setValue(dir);
      swapAnim.swap.setValue(0);
      Animated.parallel([
        Animated.timing(slide, { toValue: 0, duration: 190, useNativeDriver: true }), // finger offset melts into the slide-out
        Animated.timing(swapAnim.swap, { toValue: 1, duration: 680, easing: Easing.linear, useNativeDriver: true }),
      ]).start(() => swapAnim.swap.setValue(0));
      // Switch the day while the list is invisible (between 28 % and 42 % of the animation), so any
      // moment the phone is busy redrawing happens where you can't see it.
      const next = d + dir;
      setTimeout(() => setPickedDay(next === td ? null : next), 200);
    },
    onPanResponderTerminate: () => Animated.spring(slide, { toValue: 0, useNativeDriver: true }).start(),
  }), [day, today, slide, swapAnim]);
  // Results together with the search they belong to, so a refresh (new delays) doesn't count as a new search.
  const [found, setFound] = useState<{ search: string; trip: string; list: Journey[] } | null>(null);
  const results = found?.list;
  // Still showing another day or other stops, because a search with changes can take a moment: hide those rows.
  const stale = !!found && found.trip !== `${pairKey}|${day}`;
  const listRef = useRef<FlatList<Journey>>(null);
  const same = !!from && from.id === to?.id;
  const shown = from && to && !same ? results : undefined;
  // what the button shows: in 'auto' it's on when changes had to be used
  const transfersOn = transfers === 'on' || (transfers === 'auto' && !!shown?.some((j) => j.legs.length > 1));
  const stations = !!from && !!to && severalStations({ from: from.id, to: to.id });

  // ---- how long it takes to get to the station(s) these rides leave from ----
  const { askOnce } = useLocation();
  const leavesFrom = useMemo(() => {
    const names = [...new Set(shown?.map((j) => j.legs[0].fromName))];
    return names.length || !from ? names : [from.id];
  }, [shown, from]);
  const times = useTimesTo(leavesFrom);
  const hasResults = !!shown?.length;
  useEffect(() => { if (hasResults) askOnce(); }, [hasResults, askOnce]); // the first search is when it makes sense to ask

  // ---- typing in the From / To fields ----
  const [editing, setEditing] = useState<Field | null>(null);
  const [query, setQuery] = useState('');
  const inputs = { from: useRef<ComponentRef<typeof TextInput>>(null), to: useRef<ComponentRef<typeof TextInput>>(null) };
  const suggestions = useMemo(
    () => (editing && query.trim() ? provider.searchStops(query, 30) : []),
    [editing, query],
  );
  // Keyboard closed (back button, tap outside) = done editing.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () => setEditing(null));
    return () => sub.remove();
  }, []);

  const pick = (stop: Stop) => {
    addRecent(stop.id);
    setQuery('');
    if (editing === 'from') {
      setFrom(stop);
      if (!to) { inputs.to.current?.focus(); return; } // straight on to the next field
    } else {
      setTo(stop);
      if (!from) { inputs.from.current?.focus(); return; }
    }
    setEditing(null); // don't wait for keyboardDidHide: there is none with a hardware keyboard
    Keyboard.dismiss();
  };

  // ---- the grow animation: p 0 = panel sits exactly on the home block, 1 = full panel ----
  // Everything runs on the native thread, so opening the keyboard meanwhile can't make it stutter. Native opacity
  // on Android sometimes stops just short of 1 (home screen shines through), so once the panel has landed a plain
  // solid background takes over from the animated one.
  const [p] = useState(() => new Animated.Value(rect ? 0 : 1));
  const [cover] = useState(() => new Animated.Value(rect ? 0 : 1));
  const [landed, setLanded] = useState(!rect);
  const closing = useRef(false);
  const focusField = useCallback(() => {
    const field: Field | null = params.focus ?? (params.from && params.to ? null : 'from');
    if (field) inputs[field].current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs + params of this screen never change
  }, []);

  useEffect(() => {
    if (!rect) { // route card etc.: plain fade-in by the navigator, then the keyboard
      const timer = setTimeout(focusField, 300);
      return () => clearTimeout(timer);
    }
    const frame = requestAnimationFrame(() => {
      Animated.parallel([
        Animated.timing(p, { toValue: 1, duration: 420, easing: Easing.bezier(0.2, 0.9, 0.2, 1), useNativeDriver: true }),
        Animated.timing(cover, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]).start(({ finished }) => { if (finished) setLanded(true); });
    });
    // Open the keyboard while the panel is still growing: it slides up together with the animation
    // and is ready the moment the panel lands.
    const timer = setTimeout(focusField, 60);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [rect, p, cover, focusField]);

  // Going back (button or system back): shrink into the block first, then actually leave.
  useEffect(() => {
    if (!rect) return;
    return navigation.addListener('beforeRemove', (e) => {
      if (closing.current) return;
      e.preventDefault();
      closing.current = true;
      setLanded(false);
      Keyboard.dismiss();
      Animated.parallel([
        Animated.timing(p, { toValue: 0, duration: 360, easing: Easing.bezier(0.3, 0, 0.2, 1), useNativeDriver: true }),
        Animated.timing(cover, { toValue: 0, duration: 300, delay: 80, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]).start(() => navigation.dispatch(e.data.action));
    });
  }, [navigation, rect, p, cover]);

  const lerp = (a: number, b: number) => p.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  const fade = (from: number, to: number, out = false) =>
    p.interpolate({ inputRange: [from, to], outputRange: out ? [1, 0] : [0, 1], extrapolate: 'clamp' });
  // Panel = full size scaled onto the block; its content counter-scaled so nothing looks squashed.
  const [scale] = useState(() => {
    const r = rect ?? { x: 0, y: 0, w: W, h: H };
    const sx = p.interpolate({ inputRange: [0, 1], outputRange: [r.w / W, 1] });
    const sy = p.interpolate({ inputRange: [0, 1], outputRange: [r.h / H, 1] });
    return { sx, sy, ix: Animated.divide(1, sx), iy: Animated.divide(1, sy) };
  });
  const r = rect ?? { x: 0, y: 0, w: W, h: H };
  const bx = (W - r.w) / 2; // the block's top-left corner inside the (counter-scaled) panel content
  const by = (H - r.h) / 2;
  // where things sit inside the block (tighter on small phones, see whereCompact in index.tsx)
  const pad = params.compact ? 10 : 18;
  const stripY = params.compact ? 68 : 86;
  const dropIn = (start: number) => ({
    opacity: fade(start, Math.min(1, start + 0.45)),
    transform: [{ translateY: p.interpolate({ inputRange: [start, Math.min(1, start + 0.45)], outputRange: [14, 0], extrapolate: 'clamp' }) }],
  });

  const [turn] = useState(() => new Animated.Value(0)); // the swap button's half turn

  // ---- results for the whole day ----
  useEffect(() => {
    if (!from || !to) return; // nothing to search yet; `shown` hides old results
    let cancelled = false;
    const find = (how: Transfers) => provider.findJourneys(from.id, to.id, day, 0, { modes: modesFor(filter), limit: 500, transfers: how });
    // auto: also when the last direct ride of today has left
    const left = (j: Journey) => j.dep + Math.max(0, j.legs[0].delayMinutes ?? 0) < now.min;
    find(transfers)
      .then((list) => (transfers === 'auto' && day === now.day && list.every(left) ? find('on') : list))
      .then((list) => { if (!cancelled) setFound({ search: [from.id, to.id, filter, day, transfers].join('|'), trip: `${from.id}|${to.id}|${day}`, list }); });
    return () => { cancelled = true; };
  }, [from, to, filter, day, transfers, live, now.day, now.min]); // now.min: every minute, so delays stay fresh

  // After a new search, scroll so the first connection that hasn't left yet is at the top.
  useEffect(() => {
    if (!results?.length) return;
    if (!isToday) { listRef.current?.scrollToOffset({ offset: 0, animated: false }); return; } // other day: from the first one
    const index = results.findIndex((r) => r.dep + Math.max(0, r.legs[0].delayMinutes ?? 0) >= now.min);
    if (index === 0) { listRef.current?.scrollToOffset({ offset: 0, animated: false }); return; }
    if (index < 0) { // everything has left already: show the end, with the "tomorrow" button
      const timer = setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 80);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => listRef.current?.scrollToIndex({ index, animated: false, viewOffset: 8 }), 50);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on a new search, not every clock tick
  }, [found?.search]);

  // Star: save / unsave this A -> B as a card on the home screen.
  const saved = !!savedRoute;
  const toggleSaved = () => {
    if (!shownRoute) return;
    hapticTap();
    if (savedRoute) {
      if (savedRoute.transfers !== undefined) setTransfersPick({ pair: pairKey, on: savedRoute.transfers }); // the list stays as it is
      removeRoute(savedRoute);
    } else {
      addRoute({ ...shownRoute, ...(picked !== null && { transfers: picked }) });
    }
  };

  const field = (which: Field, stop: Stop | null, label: string) => {
    const active = editing === which;
    return (
      <Animated.View style={dropIn(which === 'from' ? 0.45 : 0.55)}>
        <Pressable
          onPress={() => inputs[which].current?.focus()}
          style={[styles.field, { backgroundColor: c.field }, active && { borderColor: c.wind }]}
        >
          <View style={[styles.dot, which === 'from' ? { backgroundColor: c.link } : { borderWidth: 3, borderColor: c.link }]} />
          <View style={{ flex: 1 }}>
            <View style={styles.labelRow}>
              <Text style={[styles.fieldLabel, { color: c.muted }]}>{label}</Text>
              {which === 'from' && !active && <StationTimes times={times} />}
            </View>
            <TextInput
              ref={inputs[which]}
              value={active ? query : stop?.name ?? ''}
              onChangeText={setQuery}
              onFocus={() => { setEditing(which); setQuery(''); }}
              onSubmitEditing={() => suggestions[0] && pick(suggestions[0])}
              placeholder={active && stop ? stop.name : t.pickStop}
              placeholderTextColor={c.faint}
              accessibilityLabel={label}
              selectionColor={c.link}
              cursorColor={c.link}
              autoCorrect={false}
              returnKeyType={which === 'from' && !to ? 'next' : 'search'}
              style={[styles.input, { color: c.text }]}
            />
          </View>
        </Pressable>
      </Animated.View>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <StatusBar style="light" />
      {/* background: fades in over the home screen while the panel grows */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, opacity: cover }]} />
      {landed && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]} />}
      {/* fills the panel's rounded top corners once it reaches the top of the screen */}
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: WHERE_PANEL_RADIUS + 4, backgroundColor: c.primary, opacity: fade(0.75, 1) }} />

      {/* ---------------- blue panel ---------------- */}
      <Animated.View style={[styles.panel, {
        backgroundColor: c.primary, height: H,
        transform: [
          { translateX: lerp(r.x + r.w / 2 - W / 2, 0) },
          { translateY: lerp(r.y + r.h / 2 - H / 2, 0) },
          { scaleX: scale.sx },
          { scaleY: scale.sy },
        ],
      }]}>
      <Animated.View style={[styles.panelInner, { paddingTop: insets.top + 8, height: H, transform: [{ scaleX: scale.ix }, { scaleY: scale.iy }] }]}>
        <WhereDecor />
        {/* what the home block shows: go button + From/To strip, fading away as it grows */}
        {rect && (
          <>
            <Animated.View pointerEvents="none" style={[styles.go, { left: bx + r.w - pad - 52, top: by + pad, backgroundColor: c.wind, opacity: fade(0, 0.3, true) }]}>
              <Icon name="arrow-right" size={26} color={c.onWind} />
            </Animated.View>
            <Animated.View pointerEvents="none" style={{ position: 'absolute', left: bx + pad, width: r.w - 2 * pad, top: by + stripY, opacity: fade(0, 0.3, true) }}>
              <FromToStrip />
            </Animated.View>
          </>
        )}
        <View style={styles.topRow}>
          <Animated.View style={{ opacity: fade(0.5, 1) }}>
            <Pressable onPress={() => router.back()} hitSlop={10} style={styles.roundBtn} accessibilityRole="button" accessibilityLabel={t.back}>
              <Icon name="arrow-left" size={22} color="#FFFFFF" />
            </Pressable>
          </Animated.View>
          {/* title glides from the block's spot to here, shrinking 30 -> 26 */}
          <Animated.Text style={[styles.title, {
            transformOrigin: 'left top',
            transform: [
              { translateX: lerp(bx + pad - 68, 0) },
              { translateY: lerp(by + pad + 7 - (insets.top + 11), 0) },
              { scale: lerp(30 / 26, 1) },
            ],
          }]}>
            {t.whereTo}
          </Animated.Text>
          <Animated.View style={{ opacity: fade(0.5, 1) }}>
            {from && to && !same ? (
              <Pressable onPress={toggleSaved} hitSlop={10} style={styles.roundBtn} accessibilityLabel={saved ? t.removeFav : t.addFav}>
                <Icon name={saved ? 'star' : 'star-outline'} size={22} color={saved ? c.wind : '#FFFFFF'} />
              </Pressable>
            ) : <View style={{ width: 40 }} />}
          </Animated.View>
        </View>

        <View style={{ gap: 8 }}>
          {field('from', from, t.from)}
          {field('to', to, t.to)}
          <Animated.View style={[styles.swapWrap, dropIn(0.6)]}>
            <Pressable
              accessibilityLabel={t.swap}
              onPress={() => {
                hapticTap();
                turn.setValue(0);
                Animated.timing(turn, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
                setFrom(to);
                setTo(from);
              }}
              style={({ pressed }) => [styles.swap, { backgroundColor: c.wind, borderColor: c.field }, pressed && { opacity: 0.8 }]}
            >
              <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
                <Icon name="swap-vertical" size={22} color={c.onWind} />
              </Animated.View>
            </Pressable>
          </Animated.View>
        </View>
        <Animated.View style={dropIn(0.6)}>
          <DayPicker onBlue value={day} today={now.day} onChange={goToDay} />
        </Animated.View>
      </Animated.View>
      </Animated.View>

      {/* ---------------- below the panel ---------------- */}
      <Animated.View style={{ flex: 1, opacity: fade(0.6, 1) }}>
      {editing ? (
        query.trim() === '' ? (
          // Nothing typed yet: recent stops, one tap away
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 40 }}>
            <StopShortcuts onPick={pick} />
            <BottomSpace />
          </ScrollView>
        ) : (
        // Typing: matching stops
        <FlatList
          data={suggestions}
          keyExtractor={(s) => s.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 40 }}
          ListEmptyComponent={<EmptyState icon="map-marker-off-outline" text={t.noResults} />}
          ListFooterComponent={BottomSpace}
          renderItem={({ item }) => (
            <StopRow stop={item} icon="arrow-top-left" onPress={() => pick(item)} />
          )}
        />
        )
      ) : (
        <>
        {/* filters stay put above the list, so Transfers is in reach wherever you scrolled */}
        {from && to && !same && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterBar} contentContainerStyle={styles.filters}>
            <ModeFilter value={filter} onChange={setFilter} />
            <TogglePill
              on={transfersOn}
              label={t.transfers}
              icon="transit-transfer"
              onPress={() => { hapticTap(); pickTransfers(!transfersOn); }}
            />
          </ScrollView>
        )}
        {/* Results – swipe left / right for the next / previous day */}
        <Animated.View style={{ flex: 1, opacity: swapAnim.opacity, transform: [{ translateX: swapAnim.x }] }} {...swipe.panHandlers}>
        <FlatList
          ref={listRef}
          style={{ opacity: stale ? 0 : 1 }}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: LIST_TOP, gap: GAP, paddingBottom: 40 + insets.bottom }}
          getItemLayout={rowLayout}
          data={shown ?? []}
          // Position as key: switching day re-uses the existing rows and only updates their content,
          // instead of throwing every row away and building new ones (that froze the swipe animation).
          keyExtractor={(_, i) => String(i)}
          ListEmptyComponent={
            same ? <EmptyState icon="map-marker" text={t.sameStop} />
              : !from || !to ? <EmptyState icon="routes" text={t.pickBoth} />
                : !shown ? undefined
                  : !provider.hasService(day) ? <EmptyState icon="calendar-remove" text={t.noService} />
                    : transfers === 'off' ? (
                      <EmptyState icon="map-marker-off-outline" title={t.noConnectionsTitle} text={t.noConnectionsDay}>
                        <Button label={t.showTransfers} icon="transit-transfer" onPress={() => pickTransfers(true)} />
                      </EmptyState>
                    ) : <EmptyState icon="map-marker-off-outline" title={t.noJourneysTitle} text={t.noJourneysDay} />
          }
          ListFooterComponent={isToday && shown?.length ? (
            <View style={{ alignItems: 'center', gap: 10, paddingTop: 16 }}>
              <T style={{ color: c.muted, fontSize: 14 }}>{t.noMoreToday}</T>
              <Button label={t.showTomorrow} icon="arrow-right" onPress={() => goToDay(now.day + 1)} />
            </View>
          ) : undefined}
          initialNumToRender={7}
          maxToRenderPerBatch={6}
          windowSize={7}
          renderItem={({ item }) => {
            const expected = item.dep + Math.max(0, item.legs[0].delayMinutes ?? 0); // planned + delay
            const gone = isToday && expected < now.min; // already departed today -> grey out
            const away = isToday ? expected - now.min : -1; // countdown only for today
            // only pass the countdown when it's shown, so far-away rows don't re-render every clock tick
            return <ConnRow item={item} day={day} stations={stations} gone={gone} away={!gone && away >= 0 && away <= 120 ? away : -1} late={!gone && tooLate(times.get(item.legs[0].fromName) ?? null, away)} />;
          }}
        />
        </Animated.View>
        </>
      )}
      </Animated.View>
    </View>
  );
}

/** One journey in the results (direct, or two rides with a change). Memoised: only re-renders when its own data changes. */
const ConnRow = memo(function ConnRow({ item, day, stations, gone, away, late }: {
  item: Journey; day: number; stations: boolean; gone: boolean; away: number; late: boolean;
}) {
  const c = useTheme();
  const { t } = useI18n();
  const [first, second] = item.legs;
  const last = second ?? first;
  const open = () => {
    if (second) router.push({ pathname: '/journey', params: { j: packJourney(item), day: String(day) } });
    else {
      router.push({
        pathname: '/trip',
        params: { ref: first.tripRef, highlight: first.fromName, until: first.toName, day: String(day), delay: String(first.delayMinutes ?? 0) },
      });
    }
  };
  return (
    <Card
      accent={gone ? c.line : modeColor(c, first.mode)}
      style={[{ height: ROW_H, flexDirection: 'column', alignItems: 'stretch', justifyContent: 'space-between', gap: 0, paddingLeft: 19 }, gone && { opacity: 0.4 }]}
      onPress={open}
    >
      {/* departure ── duration ── arrival, mode icon */}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <TimeWithDelay time={item.dep} delayMinutes={first.delayMinutes} size={22} />
        <View style={{ flex: 1, alignItems: 'center', gap: 3 }}>
          <Mono style={{ color: c.muted, fontSize: 12 }}>{fmtDuration(item.arr - item.dep)}</Mono>
          <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: modeColor(c, first.mode) }} />
            <View style={{ flex: 1, height: 2, backgroundColor: c.line }} />
            {second && ( // the change
              <>
                <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: c.text, backgroundColor: c.card }} />
                <View style={{ flex: 1, height: 2, backgroundColor: c.line }} />
              </>
            )}
            <View style={{ width: 7, height: 7, borderRadius: 4, borderWidth: 2, borderColor: modeColor(c, last.mode) }} />
          </View>
        </View>
        <TimeWithDelay time={item.arr} size={22} color={c.muted} />
        {second && second.mode !== first.mode ? (
          // train + bus: two smaller icons, overlapping
          <View style={{ width: 32, height: 32 }}>
            <ModeIcon mode={first.mode} size={21} />
            <View style={{ position: 'absolute', right: 0, bottom: 0 }}><ModeIcon mode={second.mode} size={21} /></View>
          </View>
        ) : <ModeIcon mode={first.mode} size={32} />}
      </View>
      {/* line + route name, countdown */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          {second ? <ChangeName journey={item} /> : <VehicleName conn={first} stations={stations} />}
        </View>
        {away >= 0 && <Countdown minutes={away} label={t.inMin(away)} size={13} tooLate={late} />}
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginRight: -44 }, // uses the space above the swap button too
  filterBar: { flexGrow: 0, flexShrink: 0, height: FILTER_H + 20 },
  filters: { gap: 8, paddingHorizontal: PAD, paddingTop: 12, alignItems: 'flex-start' },
  // all four corners rounded (the block has them too); the top two get covered once it reaches the top
  panel: { overflow: 'hidden', borderRadius: WHERE_PANEL_RADIUS },
  panelInner: { paddingHorizontal: 16, gap: 14 },
  go: {
    position: 'absolute', width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)',
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#FFFFFF', fontFamily: font.uiBold, fontSize: 26 },
  field: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderRadius: radius - 2, paddingHorizontal: 14, height: 60, paddingRight: 60,
    borderWidth: 3, borderColor: 'transparent',
  },
  fieldLabel: { fontFamily: font.uiBold, fontSize: 12, marginTop: 2 },
  input: { fontFamily: font.uiBold, fontSize: 17, paddingVertical: 2, paddingHorizontal: 0 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  swapWrap: { position: 'absolute', right: 10, top: '50%', marginTop: -23 },
  swap: {
    width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
    borderWidth: 3,
  },
});
