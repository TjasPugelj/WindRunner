// A vertical list whose items can be reordered by dragging: long-press an item (the item calls
// startDrag from its own onLongPress), it lifts up, follows the finger, the others slide aside,
// and on release it snaps into its new place. Released without moving = onStillRelease.
//
// Plain touch events on the container (onTouchMove / onTouchEnd) are used instead of a responder,
// so we never fight the item's Pressable for the touch. The parent should turn its ScrollView's
// scrolling off while dragging (onDragChange).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, View, type GestureResponderEvent } from 'react-native';

type Layout = { y: number; h: number };

export function SortableList<T>({ items, keyOf, gap, renderItem, onMove, onStillRelease, onDragChange }: {
  items: T[];
  keyOf: (item: T) => string;
  gap: number;
  renderItem: (item: T, startDrag: () => void, index: number) => ReactNode;
  onMove: (from: number, to: number) => void;
  onStillRelease?: (index: number) => void;
  onDragChange?: (dragging: boolean) => void;
}) {
  const [drag, setDrag] = useState<number | null>(null); // index being dragged
  const [hover, setHover] = useState(0); // where it would land
  const [layouts, setLayouts] = useState<Layout[]>([]);
  const [dy] = useState(() => new Animated.Value(0));
  const [lift] = useState(() => new Animated.Value(0));
  const startY = useRef(0);
  const moved = useRef(false);
  const dropping = useRef(false);

  // Reset the dragged item's offset only after the reordered list has rendered – no one-frame jump.
  useLayoutEffect(() => { if (drag === null) dy.setValue(0); }, [drag, dy]);
  useEffect(() => { onDragChange?.(drag !== null); }, [drag, onDragChange]);

  // (moved is reset at every touch start, so this only touches state + animations)
  const startDrag = (i: number) => {
    dy.setValue(0);
    setDrag(i);
    setHover(i);
    Animated.spring(lift, { toValue: 1, friction: 6, useNativeDriver: false }).start();
  };

  /** Distance the dragged item travels to land on `to`. */
  const offsetTo = (from: number, to: number) => {
    let d = 0;
    if (to > from) for (let j = from + 1; j <= to; j++) d += (layouts[j]?.h ?? 0) + gap;
    else for (let j = to; j < from; j++) d -= (layouts[j]?.h ?? 0) + gap;
    return d;
  };

  const onTouchMove = (e: GestureResponderEvent) => {
    if (drag === null || dropping.current) return;
    const d = e.nativeEvent.pageY - startY.current;
    if (Math.abs(d) > 6) moved.current = true;
    dy.setValue(d);
    const me = layouts[drag];
    if (!me) return;
    const center = me.y + me.h / 2 + d;
    let target = drag;
    for (let j = drag + 1; j < layouts.length; j++) if (center > layouts[j].y + layouts[j].h / 2) target = j;
    for (let j = drag - 1; j >= 0; j--) if (center < layouts[j].y + layouts[j].h / 2) target = j;
    if (target !== hover) setHover(target);
  };

  const onTouchEnd = () => {
    if (drag === null || dropping.current) return;
    const from = drag;
    const to = hover;
    Animated.spring(lift, { toValue: 0, friction: 7, useNativeDriver: false }).start();
    if (!moved.current) {
      setDrag(null);
      onStillRelease?.(from);
      return;
    }
    // glide into the gap, then really reorder
    dropping.current = true;
    Animated.spring(dy, { toValue: offsetTo(from, to), friction: 8, tension: 90, useNativeDriver: false }).start(() => {
      if (to !== from) onMove(from, to);
      setDrag(null);
      dropping.current = false;
    });
  };

  // How far a non-dragged item has to move aside to make room.
  const shiftOf = (i: number) => {
    if (drag === null || i === drag) return 0;
    const room = (layouts[drag]?.h ?? 0) + gap;
    if (drag < i && i <= hover) return -room;
    if (hover <= i && i < drag) return room;
    return 0;
  };

  return (
    <View
      style={{ gap }}
      onTouchStart={(e) => { startY.current = e.nativeEvent.pageY; moved.current = false; }}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      {items.map((item, i) => {
        const dragging = i === drag;
        return (
          <Shift
            key={keyOf(item)}
            target={shiftOf(i)}
            animate={drag !== null}
            onLayout={(l) => setLayouts((prev) => {
              const next = prev.slice(0, items.length);
              next[i] = l;
              return next;
            })}
            style={dragging ? {
              zIndex: 10, elevation: 12,
              transform: [{ translateY: dy }, { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }],
              opacity: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.95] }),
            } : undefined}
          >
            {renderItem(item, () => startDrag(i), i)}
          </Shift>
        );
      })}
    </View>
  );
}

/** Wrapper that slides an item aside (animated while dragging, instantly once the list is reordered). */
function Shift({ target, animate, onLayout, style, children }: {
  target: number; animate: boolean; onLayout: (l: Layout) => void;
  style?: object; children: ReactNode;
}) {
  const [v] = useState(() => new Animated.Value(0));
  useLayoutEffect(() => {
    if (animate) Animated.spring(v, { toValue: target, friction: 9, tension: 80, useNativeDriver: false }).start();
    else v.setValue(target);
  }, [target, animate, v]);
  return (
    <Animated.View
      onLayout={(e) => onLayout({ y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height })}
      style={[{ transform: [{ translateY: v }] }, style]}
    >
      {children}
    </Animated.View>
  );
}
