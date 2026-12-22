// Home screen:
//   top:     WindRunner logo (tap = Settings) and a settings button
//   block:   "Where to?" with a From → To strip and little trains – opens the connection search
//   below:   My routes – saved routes as tickets
//
// Opening "Where to?": we measure where the block sits and pass it to the search screen, which is
// transparent and grows its panel out of exactly that spot (see connections.tsx).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DeleteRouteDialog } from '../components/DeleteRouteDialog';
import { FromToStrip } from '../components/FromToStrip';
import { RouteCard } from '../components/RouteCard';
import { StatusBar } from '../components/ScreenEdges';
import { SortableList } from '../components/SortableList';
import { WhereDecor } from '../components/WhereDecor';
import { Button, EmptyState, Icon, SectionTitle, shadow, WindStreak } from '../components/ui';
import { routeKey, useFavourites, type FavRoute } from '../lib/favourites';
import { hapticPickUp } from '../lib/haptics';
import { useI18n } from '../lib/i18n';
import { font, radius, useTheme } from '../lib/theme';
import { useNow } from '../lib/useNow';

const GAP = 14; // between the blocks and cards, and under the second card
/** Below this height (without the status bar) everything gets a bit tighter, so two route cards still fit. */
const COMPACT_BELOW = 750;

export default function Home() {
  const c = useTheme();
  const { t } = useI18n();
  const { loaded, routes, removeRoute, moveRoute } = useFavourites();
  const [toDelete, setToDelete] = useState<FavRoute | null>(null); // asking whether to delete this one
  const [dragging, setDragging] = useState(false); // a route card is being dragged: no scrolling meanwhile
  // At the top, exactly two route cards fill the rest of the screen: the third starts right below the edge.
  // Once you scroll and there is more below, a soft fade covers the edge where a card is cut off.
  const [cutOff, setCutOff] = useState(false);
  const [viewH, setViewH] = useState(0);
  const [listY, setListY] = useState(0);
  const cardHeight = viewH && listY ? Math.ceil((viewH - listY - 2 * GAP) / 2) : 0; // 0 = not measured yet
  const scroll = useRef({ y: 0, view: 0, content: 0 });
  const onScrolled = (change: Partial<typeof scroll.current>) => { // no redraw while scrolling, only when the answer changes
    const s = Object.assign(scroll.current, change);
    setCutOff(s.y > 4 && s.content - s.y - s.view > 4);
  };
  const now = useNow(); // ticks every 30 s so the countdowns update
  const insets = useSafeAreaInsets();
  const frame = useSafeAreaFrame();
  const screenH = viewH || frame.height; // what the app really covers; the window size leaves out the system bars
  const { fontScale } = useWindowDimensions();
  const compact = screenH - insets.top < COMPACT_BELOW * Math.max(1, fontScale);
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const blockRef = useRef<ComponentRef<typeof View>>(null);
  // While the search panel grows out of the block, the block itself is hidden – otherwise you'd see
  // two boxes for a moment. It comes back when we're on this screen again (the panel has shrunk onto it).
  const [blockHidden, setBlockHidden] = useState(false);
  useFocusEffect(useCallback(() => setBlockHidden(false), []));

  const openSearch = (field: 'from' | 'to') => {
    // Measured from the top of this screen: "in window" is off by the status bar in Expo Go.
    rootRef.current?.measureInWindow((rootX: number, rootY: number) => {
      blockRef.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
        setBlockHidden(true);
        router.push({ pathname: '/connections', params: { focus: field, rect: [x - rootX, y - rootY, w, h].map(Math.round).join(','), ...(compact && { compact: '1' }) } });
      });
    });
  };

  return (
    <View ref={rootRef} collapsable={false} style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={c.dark ? 'light' : 'dark'} />
      <ScrollView
        scrollEnabled={!dragging}
        // -2: cards are rounded up, so with just two there's nothing to scroll
        contentContainerStyle={[styles.wrap, { paddingTop: insets.top + (compact ? 10 : 16), paddingBottom: insets.bottom + GAP - 2 }]}
        scrollEventThrottle={32}
        onScroll={(e) => onScrolled({ y: e.nativeEvent.contentOffset.y })}
        onLayout={(e) => { const { height } = e.nativeEvent.layout; setViewH(height); onScrolled({ view: height }); }}
        onContentSizeChange={(_, content) => onScrolled({ content })}
      >
        <View style={[styles.topRow, compact && { marginBottom: 0 }]}>
          <Logo onPress={() => router.push('/about')} />
          <Pressable
            onPress={() => router.push('/about')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t.settings}
            style={({ pressed }) => [styles.settings, shadow, { backgroundColor: c.card }, pressed && { opacity: 0.6 }]}
          >
            <Icon name="cog" size={22} color={c.muted} />
          </Pressable>
        </View>

        {/* ---- "Where to?" block ---- */}
        <View ref={blockRef} collapsable={false} style={{ opacity: blockHidden ? 0 : 1 }}>
          <WhereTo onPress={openSearch} compact={compact} />
        </View>

        {/* ---- My routes ---- */}
        <View style={[styles.sectionRow, compact && { marginTop: 0 }]}>
          <SectionTitle>{t.myRoutes}</SectionTitle>
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={() => router.push('/add-route')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t.newRoute}
            style={({ pressed }) => [styles.addBtn, { backgroundColor: c.primarySoft }, pressed && { opacity: 0.6 }]}
          >
            <Icon name="plus" size={16} color={c.link} />
            <Text style={{ color: c.link, fontSize: 14, fontFamily: font.uiBold }}>{t.addRoute.replace(/^\+\s*/, '')}</Text>
          </Pressable>
        </View>

        {loaded && routes.length === 0 && (
          <View style={[styles.empty, { backgroundColor: c.card }, shadow]}>
            <EmptyState icon="ticket-confirmation-outline" title={t.emptyRoutesTitle} text={t.emptyRoutesText}>
              <View style={{ marginTop: 6 }}><Button label={t.newRoute} icon="plus" onPress={() => router.push('/add-route')} /></View>
            </EmptyState>
          </View>
        )}

        {/* hold a card to pick it up and drag it up/down; hold + let go without moving = delete dialog */}
        <View onLayout={(e) => setListY(e.nativeEvent.layout.y)} style={{ opacity: cardHeight ? 1 : 0 }}>
        <SortableList
          items={routes}
          keyOf={routeKey}
          gap={GAP}
          onMove={moveRoute}
          onDragChange={setDragging}
          onStillRelease={(i) => setToDelete(routes[i] ?? null)}
          renderItem={(r, startDrag, i) => (
            <RouteCard
              index={i}
              height={cardHeight}
              compact={compact}
              route={r}
              now={now}
              onPress={(withChange) => router.push({
                pathname: '/connections',
                params: { from: r.from, to: r.to, ...(r.mode && { mode: r.mode }), ...(withChange && { transfers: '1' }) },
              })}
              onLongPress={() => { hapticPickUp(); startDrag(); }}
            />
          )}
        />
        </View>
      </ScrollView>
      {cutOff && <BottomFade color={c.bg} />}
      <DeleteRouteDialog
        route={toDelete}
        onCancel={() => setToDelete(null)}
        onDelete={(r) => { removeRoute(r); setToDelete(null); }}
      />
    </View>
  );
}

/** Background-coloured fade over the bottom edge (stacked strips, no gradient library needed). */
function BottomFade({ color }: { color: string }) {
  const steps = 12;
  return (
    <View pointerEvents="none" style={styles.fade}>
      {Array.from({ length: steps }, (_, i) => (
        <View key={i} style={{ flex: 1, backgroundColor: color, opacity: ((i + 1) / steps) ** 1.6 }} />
      ))}
    </View>
  );
}

/** Logo row: wind icon in a yellow square + "Wind" "Runner" wordmark with a drifting streak. Tap = Settings. */
function Logo({ onPress }: { onPress: () => void }) {
  const c = useTheme();
  const { t } = useI18n();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t.settings}
      style={({ pressed }) => [styles.logoRow, pressed && { opacity: 0.6 }]}
    >
      <View style={[styles.logoMark, { backgroundColor: c.wind }]}>
        <Icon name="weather-windy" size={20} color={c.onWind} />
      </View>
      <View>
        <Text style={[styles.logoText, { color: c.text }]}>
          Wind<Text style={{ color: c.link }}>Runner</Text>
        </Text>
        <View style={{ marginTop: -1, marginLeft: 2 }}>
          <WindStreak width={46} color={c.wind} thickness={3} randomLength />
        </View>
      </View>
    </Pressable>
  );
}

/**
 * The big blue "Where to?" block: title, a From → To strip (dot ─ ─ ring, like a route on a map),
 * a round yellow go-button, and a little train riding along a tilted track in the background.
 * Tap anywhere = open the connection search.
 */
function WhereTo({ onPress, compact }: { onPress: (field: 'from' | 'to') => void; compact: boolean }) {
  const c = useTheme();
  const { t } = useI18n();
  return (
    <Pressable
      onPress={() => onPress('from')}
      style={({ pressed }) => [styles.where, compact && styles.whereCompact, { backgroundColor: c.primary }, shadow, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <WhereDecor />

      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.whereTitle}>{t.whereTo}</Text>
        </View>
        <View style={[styles.go, { backgroundColor: c.wind }]}>
          <Icon name="arrow-right" size={26} color={c.onWind} />
        </View>
      </View>

      <FromToStrip onPress={onPress} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: GAP },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 56 },

  where: { borderRadius: radius + 6, padding: 18, paddingBottom: 60, gap: 16, overflow: 'hidden' },
  whereCompact: { padding: 10, paddingBottom: 46, gap: 6 },
  whereTitle: { color: '#FFFFFF', fontFamily: font.uiBold, fontSize: 30 },
  go: {
    width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center',
    borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)',
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  settings: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoMark: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-8deg' }] },
  logoText: { fontFamily: font.uiBold, fontSize: 24, letterSpacing: -0.5 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  empty: { borderRadius: radius + 4 },
});
