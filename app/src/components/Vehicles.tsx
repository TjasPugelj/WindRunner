// The little trains and the plane of the "Where to?" panel: a simple, chunky cartoon style.
// Flat colours, soft corners, big windows, few details. (On purpose not realistic.)
// Everything faces right; 1 drawing unit = 1 px. Trains stand on the bottom edge of their drawing.
// WhereDecor.tsx decides when they come by and moves them.
import { Children, type ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

const INK = '#1B2450'; // wheels, frames
const GLASS = '#A9DCFF';
const WHITE = '#FFFFFF';
const CREAM = '#FFE9BF';
const YELLOW = '#FFC233';
const RED = '#F0525A';
const DARK_RED = '#C93A47';
const MINT = '#5FD3BC';
const ORANGE = '#FF8A5C';

/** Every train vehicle is this tall, so they line up; the wheels stand on the bottom edge. */
const H = 32;

const Wheel = ({ x, r = 3.8 }: { x: number; r?: number }) => (
  <G>
    <Circle cx={x} cy={H - r} r={r} fill={INK} />
    <Circle cx={x} cy={H - r} r={r * 0.4} fill={WHITE} />
  </G>
);

const Vehicle = ({ w, flip, children }: { w: number; flip?: boolean; children: ReactNode }) => (
  <Svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} style={flip ? { transform: [{ scaleX: -1 }] } : undefined}>
    {children}
  </Svg>
);

/** Puts the vehicles in a row with a small coupling in each gap. */
function Train({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
      {Children.toArray(children).map((vehicle, i) => (
        <View key={i} style={{ marginLeft: i ? GAP : 0 }}>
          {i > 0 && <View style={{ position: 'absolute', left: -GAP - 2, bottom: 7, width: GAP + 4, height: 3, backgroundColor: INK }} />}
          {vehicle}
        </View>
      ))}
    </View>
  );
}
const GAP = 3;

// ---------------------------------------------------------------- 1. passenger train

const CAB_W = 48, CAR_W = 40;

const Cab = ({ flip }: { flip?: boolean }) => (
  <Vehicle w={CAB_W} flip={flip}>
    <Wheel x={11} />
    <Wheel x={34} />
    <Path d="M0 10 Q0 6 4 6 H24 C38 6 47 15 47 23 Q47 27 43 27 H3 Q0 27 0 24 Z" fill={WHITE} />
    <Path d="M0 21 H46.8 Q47 22 47 23 Q47 27 43 27 H3 Q0 27 0 24 Z" fill={YELLOW} />
    <Rect x={5} y={10} width={13} height={8} rx={3} fill={GLASS} />
    <Path d="M25 10 C32 10 37.5 13.5 40 18 H25 Q22.5 18 22.5 15.5 V12.5 Q22.5 10 25 10 Z" fill={GLASS} />
  </Vehicle>
);

const Carriage = () => (
  <Vehicle w={CAR_W}>
    <Wheel x={10} />
    <Wheel x={30} />
    <Rect x={0} y={6} width={CAR_W} height={21} rx={4} fill={WHITE} />
    <Path d="M0 21 H40 V23 Q40 27 36 27 H4 Q0 27 0 23 Z" fill={YELLOW} />
    <Rect x={5} y={10} width={13} height={8} rx={3} fill={GLASS} />
    <Rect x={22} y={10} width={13} height={8} rx={3} fill={GLASS} />
  </Vehicle>
);

export const passengerLength = (cars: number) => CAB_W * 2 + cars * CAR_W + (cars + 1) * GAP;

export const PassengerTrain = ({ cars }: { cars: number }) => (
  <Train>
    <Cab flip />
    {Array.from({ length: cars }, (_, i) => <Carriage key={i} />)}
    <Cab />
  </Train>
);

// ---------------------------------------------------------------- 2. steam train

const COACH_W = 38, TENDER_W = 24, LOCO_W = 56;

const Coach = () => (
  <Vehicle w={COACH_W}>
    <Wheel x={9} />
    <Wheel x={29} />
    <Rect x={2} y={8} width={34} height={19} rx={3} fill={RED} />
    <Path d="M0 10.5 Q0 5 6 5 H32 Q38 5 38 10.5 Z" fill={CREAM} />
    <Rect x={6} y={13} width={11} height={8} rx={3} fill={CREAM} />
    <Rect x={21} y={13} width={11} height={8} rx={3} fill={CREAM} />
  </Vehicle>
);

const Tender = () => (
  <Vehicle w={TENDER_W}>
    <Circle cx={7.5} cy={13} r={4} fill={INK} />
    <Circle cx={13} cy={11.5} r={4.6} fill={INK} />
    <Circle cx={18} cy={13.4} r={3.4} fill={INK} />
    <Wheel x={6.5} />
    <Wheel x={17.5} />
    <Path d="M1 13.5 H23 V24 Q23 27 20 27 H4 Q1 27 1 24 Z" fill={DARK_RED} />
  </Vehicle>
);

const SteamLoco = () => (
  <Vehicle w={LOCO_W}>
    {/* chimney, dome */}
    <Path d="M39 14 L37 4.5 Q36.6 2.5 38.6 2.5 H47.4 Q49.4 2.5 49 4.5 L47 14 Z" fill={YELLOW} />
    <Path d="M23 14 V11.5 a4.5 4.5 0 0 1 9 0 V14 Z" fill={YELLOW} />
    {/* boiler, cab, roof */}
    <Path d="M14 12 H45 Q53 12 53 19.5 Q53 27 45 27 H14 Z" fill={RED} />
    <Path d="M2 7 H19 V27 H5 Q2 27 2 24 Z" fill={DARK_RED} />
    <Path d="M0 8 Q0 3 5 3 H17 Q22 3 22 8 Z" fill={CREAM} />
    <Rect x={6} y={11} width={9} height={8} rx={3} fill={CREAM} />
    <Circle cx={51.5} cy={18} r={2.6} fill={CREAM} />
    <Path d="M48 25 H51.5 L55.5 31 H48 Z" fill={INK} />
    <Wheel x={11} r={5.4} />
    <Wheel x={25} r={5.4} />
    <Wheel x={39} r={5.4} />
  </Vehicle>
);

export const steamLength = (cars: number) => cars * COACH_W + TENDER_W + LOCO_W + (cars + 1) * GAP;

/** `smoke` is drawn right above the chimney. */
export const SteamTrain = ({ cars, smoke }: { cars: number; smoke: ReactNode }) => (
  <Train>
    {Array.from({ length: cars }, (_, i) => <Coach key={i} />)}
    <Tender />
    <View>
      <View style={{ position: 'absolute', left: 38.5, top: -6 }}>{smoke}</View>
      <SteamLoco />
    </View>
  </Train>
);

// ---------------------------------------------------------------- 3. freight train

export type Wagon = 'container' | 'tank';
const WAGON_W = 40, DIESEL_W = 50;
const CONTAINER_COLORS = [YELLOW, MINT, WHITE, ORANGE];

const WagonBase = () => (
  <G>
    <Wheel x={9} />
    <Wheel x={31} />
    <Rect x={0} y={23.5} width={WAGON_W} height={3.5} rx={1.7} fill={INK} />
  </G>
);

const Container = ({ color }: { color: string }) => (
  <Vehicle w={WAGON_W}>
    <WagonBase />
    <Rect x={2} y={7} width={36} height={16.5} rx={3} fill={color} />
    {[9, 18.5, 28].map((x) => <Rect key={x} x={x} y={11} width={3} height={8.5} rx={1.5} fill={INK} opacity={0.16} />)}
  </Vehicle>
);

const Tank = () => (
  <Vehicle w={WAGON_W}>
    <WagonBase />
    <Rect x={16} y={5} width={8} height={6} rx={2} fill={MINT} />
    <Rect x={1} y={8} width={38} height={15.5} rx={7.7} fill={WHITE} />
    <Rect x={16} y={8} width={8} height={15.5} fill={MINT} />
  </Vehicle>
);

const Diesel = () => (
  <Vehicle w={DIESEL_W}>
    <Wheel x={10} />
    <Wheel x={38} />
    <Path d="M0 13 Q0 9 4 9 H23 V8 Q23 4 27 4 H36 Q39 4 40.4 7 L43 13 Q49 13.6 49 19 V23 Q49 27 45 27 H4 Q0 27 0 23 Z" fill={ORANGE} />
    <Path d="M0 20 H49 V23 Q49 27 45 27 H4 Q0 27 0 23 Z" fill={WHITE} />
    <Path d="M29.5 7.5 H35 Q36.8 7.5 37.6 9.2 L39.4 13.4 Q40 15 38.4 15 H29.5 Q27 15 27 12.5 V10 Q27 7.5 29.5 7.5 Z" fill={GLASS} />
    <Rect x={5} y={12.5} width={14} height={3} rx={1.5} fill={INK} opacity={0.16} />
  </Vehicle>
);

export const freightLength = (wagons: number) => wagons * (WAGON_W + GAP) + DIESEL_W;

export const FreightTrain = ({ wagons }: { wagons: Wagon[] }) => (
  <Train>
    {wagons.map((w, i) => (w === 'tank'
      ? <Tank key={i} />
      : <Container key={i} color={CONTAINER_COLORS[(i + wagons.length) % CONTAINER_COLORS.length]} />))}
    <Diesel />
  </Train>
);

// ---------------------------------------------------------------- the plane

export const PLANE_W = 92;

/** Chubby little plane with a few streaks of wind behind it. */
export const Plane = () => (
  <Svg width={PLANE_W} height={34} viewBox={`0 0 ${PLANE_W} 34`}>
    <Rect x={14} y={13} width={16} height={3} rx={1.5} fill={WHITE} opacity={0.35} />
    <Rect x={0} y={19} width={28} height={3} rx={1.5} fill={WHITE} opacity={0.35} />
    <G x={34}>
      {/* far wing, tail, body, near wing */}
      <Path d="M27 11 L21.5 5 Q20 3 22.5 3 H25 Q27 3 28.4 4.6 L35 11 Z" fill="#DB9A12" />
      <Path d="M4 15 L0.6 4.6 Q0 2 2.6 2 H6 Q8 2 9.2 3.6 L17 13 Z" fill={YELLOW} />
      <Path d="M2 14 Q3 10 9 10 H38 C49 10 57 14 57 18.5 C57 23 49 26 38 26 H22 C10 26 1 20 2 14 Z" fill={WHITE} />
      <Path d="M43.5 13 Q49.5 13.6 52.4 16.6 Q53 18 51.4 18 H45 Q42.5 18 42.5 15.5 V14 Q42.5 13 43.5 13 Z" fill={GLASS} />
      {[17, 24.5, 32].map((x) => <Circle key={x} cx={x} cy={15.6} r={2.1} fill={GLASS} />)}
      <Path d="M23 20 H36 Q38.5 20 37 22 L29.4 31.4 Q28 33 26 33 H22.6 Q20 33 20.6 30.6 Z" fill={YELLOW} />
    </G>
  </Svg>
);
