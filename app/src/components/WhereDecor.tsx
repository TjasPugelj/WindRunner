// Background decoration of the blue "Where to?" panels (home block + connection search):
// soft white circles and a tilted rail track (side view). At random moments (on average every
// ~10 s) one of three little trains drives across, each time with a random length:
//   passenger: cab – 1..3 carriages – cab
//   steam:     1..3 old coaches – tender – steam engine with smoke
//   freight:   2..5 mixed wagons (containers, tanks) – diesel locomotive
// The drawings themselves are in Vehicles.tsx.
import { useIsFocused } from 'expo-router';
import { memo, useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import { radius } from '../lib/theme';
import { FreightTrain, freightLength, PassengerTrain, passengerLength, Plane, PLANE_W, SteamTrain, steamLength, type Wagon } from './Vehicles';

/** Height of the blue panel on the search screen (without the status bar) and its bottom corner radius.
 *  The home screen's "grow into the panel" animation ends at exactly this size. */
export const WHERE_PANEL_BODY = 292; // top row + 2 fields + day pills + room for the track
export const WHERE_PANEL_RADIUS = radius + 12;

// isInteraction: false on every animation here: they never end, and the web version of FlatList
// waits for running "interactions" before it draws more rows.
// memo: typing or a new minute on the screen around it doesn't touch the moving parts.
export const WhereDecor = memo(function WhereDecor() {
  const visible = useIsFocused(); // nothing drives around behind another screen
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Blobs />
      <Track>{visible && <Trains />}</Track>
      {visible && <PlaneFlyby />}
    </View>
  );
});

/** Just the soft white circles – used by every coloured header and tile. */
export function Blobs() {
  return (
    <>
      <View style={[styles.blob, { width: 170, height: 170, right: -50, top: -80, backgroundColor: 'rgba(255,255,255,0.12)' }]} />
      <View style={[styles.blob, { width: 70, height: 70, right: 90, top: -36, backgroundColor: 'rgba(255,255,255,0.08)' }]} />
    </>
  );
}

// ---------------------------------------------------------------- the rare plane

const PLANE_MIN_WAIT_MS = 40_000; // after showing up, the plane comes back only after 40..140 s
const PLANE_MAX_WAIT_MS = 140_000;
const PLANE_FLIGHT_MS = 5000;

/** Very rarely, a small plane flies across the top of the panel, climbing a little, with a contrail. */
function PlaneFlyby() {
  const [x] = useState(() => new Animated.Value(0));
  const [flying, setFlying] = useState(false);
  const { width } = useWindowDimensions();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let anim: Animated.CompositeAnimation | undefined;
    const schedule = () => {
      const wait = PLANE_MIN_WAIT_MS + Math.random() * (PLANE_MAX_WAIT_MS - PLANE_MIN_WAIT_MS);
      timer = setTimeout(() => {
        x.setValue(0);
        setFlying(true);
        anim = Animated.timing(x, { toValue: 1, duration: PLANE_FLIGHT_MS, easing: Easing.linear, isInteraction: false, useNativeDriver: true });
        anim.start(({ finished }) => {
          setFlying(false);
          if (finished) schedule();
        });
      }, wait);
    };
    schedule();
    return () => { clearTimeout(timer); anim?.stop(); };
  }, [x]);

  if (!flying) return null;
  // Comes in low on the left, climbs and leaves through the TOP edge about 2/3 of the way across.
  const exitX = width * 0.67;
  return (
    <Animated.View
      renderToHardwareTextureAndroid
      style={{
        position: 'absolute', top: 24, left: 0,
        transform: [
          { translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-PLANE_W, exitX] }) },
          { translateY: x.interpolate({ inputRange: [0, 1], outputRange: [10, -70] }) },
          { rotate: '-9deg' },
        ],
      }}
    >
      <Plane />
    </Animated.View>
  );
}

// ---------------------------------------------------------------- scheduling the trains

type Run =
  | { kind: 'passenger'; cars: number }
  | { kind: 'steam'; cars: number }
  | { kind: 'freight'; wagons: Wagon[] };

const SPEED = 0.095; // px per millisecond; a crossing takes about 6 s, longer trains a bit more
// Random pause after each train: 0..9 s (average 4.5 s). So on average a new train starts
// every ~11 s.
const MAX_PAUSE_MS = 9000;
const rnd = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));

function randomRun(): Run {
  const k = rnd(0, 2);
  if (k === 0) return { kind: 'passenger', cars: rnd(1, 3) };
  if (k === 1) return { kind: 'steam', cars: rnd(1, 3) };
  return { kind: 'freight', wagons: Array.from({ length: rnd(2, 5) }, () => (Math.random() < 0.65 ? 'container' : 'tank')) };
}

/** Length of a train in px, so it starts and ends fully off-screen. */
function trainLength(r: Run) {
  if (r.kind === 'passenger') return passengerLength(r.cars);
  if (r.kind === 'steam') return steamLength(r.cars);
  return freightLength(r.wagons.length);
}

/** Rail track across the bottom of the panel (side view): the rail on top, sleepers (ties) as short stubs underneath. */
function Track({ children }: { children: ReactNode }) {
  return (
    <View style={styles.trackWrap}>
      <View style={styles.rail} />
      <View style={styles.sleepers}>
        {Array.from({ length: 40 }, (_, i) => <View key={i} style={styles.sleeper} />)}
      </View>
      {children}
    </View>
  );
}

/** Runs a random train, waits a random pause, repeats. */
function Trains() {
  const [x] = useState(() => new Animated.Value(0));
  const [run, setRun] = useState<{ train: Run; n: number }>(() => ({ train: randomRun(), n: 0 }));
  const len = trainLength(run.train);
  const { width } = useWindowDimensions(); // the panel is (almost) as wide as the screen

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    x.setValue(0);
    const anim = Animated.timing(x, {
      // steady speed, like a train passing by
      toValue: 1, duration: (width + len + 80) / SPEED, easing: Easing.linear, isInteraction: false, useNativeDriver: true,
    });
    anim.start(({ finished }) => {
      if (!finished) return; // screen closed
      timer = setTimeout(() => setRun((r) => ({ train: randomRun(), n: r.n + 1 })), Math.random() * MAX_PAUSE_MS);
    });
    return () => { anim.stop(); if (timer) clearTimeout(timer); };
  }, [run, len, width, x]);

  const t = run.train;
  return (
    <Animated.View
        // one picture for the graphics chip to slide along, instead of many small ones (the steam train's smoke changes all the time)
        renderToHardwareTextureAndroid={t.kind !== 'steam'}
        style={[styles.train, {
          // starts completely left of the panel, ends completely past its right edge – drives in and off
          transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-len - 20, width + 60] }) }],
        }]}
      >
        {t.kind === 'passenger' && <PassengerTrain cars={t.cars} />}
        {t.kind === 'steam' && <SteamTrain cars={t.cars} smoke={<Smoke />} />}
        {t.kind === 'freight' && <FreightTrain wagons={t.wagons} />}
    </Animated.View>
  );
}

// ---------------------------------------------------------------- smoke

/** Puffs of smoke rising from the chimney, drifting back (left) as the train drives, and fading. */
function Smoke() {
  return (
    <View>
      {[0, 1, 2, 3].map((i) => <Puff key={i} delay={i * 350} />)}
    </View>
  );
}

function Puff({ delay }: { delay: number }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, delay, duration: 1400, easing: Easing.out(Easing.quad), isInteraction: false, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, delay: 1400 - delay, duration: 0, isInteraction: false, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v, delay]);
  return (
    <Animated.View
      style={{
        position: 'absolute', width: 9, height: 9, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.75)',
        opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.9, 0] }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -22] }) },
          { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, -16] }) },
          { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.8] }) },
        ],
      }}
    />
  );
}

const styles = StyleSheet.create({
  blob: { position: 'absolute', borderRadius: 999 },
  trackWrap: { position: 'absolute', left: -30, right: -30, bottom: 14, transform: [{ rotate: '-4deg' }] },
  rail: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)' },
  sleepers: { flexDirection: 'row', justifyContent: 'space-between', height: 4, paddingHorizontal: 2 },
  sleeper: { width: 6, height: 4, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)' },
  // bottom = rail (3) + sleepers (4): the wheels stand right on top of the rail
  train: { position: 'absolute', left: 0, bottom: 7 },
});
