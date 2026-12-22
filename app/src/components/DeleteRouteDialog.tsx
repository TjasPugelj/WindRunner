// "Delete this route?" window: shows which route it is, so you can't delete the wrong card by accident.
// Tap outside or the back button = keep it.
import { useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import type { FavRoute } from '../lib/favourites';
import { hapticTap } from '../lib/haptics';
import { useI18n } from '../lib/i18n';
import { modeColor, onModeColor, radius, useTheme } from '../lib/theme';
import { Button, Icon, T } from './ui';

export function DeleteRouteDialog({ route, onCancel, onDelete }: {
  /** The route to ask about; null = closed. */
  route: FavRoute | null;
  onCancel: () => void;
  onDelete: (r: FavRoute) => void;
}) {
  const c = useTheme();
  const { t } = useI18n();
  const [grow] = useState(() => new Animated.Value(0));
  // Keep showing the last route while the window fades out.
  const [last, setLast] = useState(route);
  if (route && route !== last) setLast(route);

  const stop = (name: string, ring?: boolean) => (
    <View style={styles.stop}>
      <View style={[styles.dot, ring ? { borderWidth: 3, borderColor: c.link } : { backgroundColor: c.link }]} />
      <T bold numberOfLines={2} style={{ flex: 1, fontSize: 17 }}>{name}</T>
    </View>
  );

  return (
    <Modal
      visible={!!route}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
      onShow={() => {
        grow.setValue(0);
        Animated.spring(grow, { toValue: 1, friction: 7, tension: 110, useNativeDriver: true }).start();
      }}
    >
      <View style={styles.center}>
        <Pressable accessibilityLabel={t.cancel} style={[StyleSheet.absoluteFill, styles.backdrop]} onPress={onCancel} />
        <Animated.View
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: c.card, transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }]}
        >
          <View style={[styles.bin, { backgroundColor: c.delaySoft }]}>
            <Icon name="trash-can-outline" size={32} color={c.delay} />
          </View>
          <T bold style={{ fontSize: 22, textAlign: 'center' }}>{t.deleteRouteQ}</T>

          {last && (
            <View style={[styles.route, { backgroundColor: c.bg }]}>
              <View style={{ flex: 1, gap: 14 }}>
                <View style={[styles.line, { backgroundColor: c.lineHi }]} />
                {stop(last.from)}
                {stop(last.to, true)}
              </View>
              {last.mode && (
                <View style={[styles.mode, { backgroundColor: modeColor(c, last.mode) }]}>
                  <Icon name={last.mode} size={15} color={onModeColor(last.mode)} />
                  <T bold style={{ fontSize: 13, color: onModeColor(last.mode) }}>{t[last.mode]}</T>
                </View>
              )}
            </View>
          )}

          <View style={styles.buttons}>
            <View style={{ flex: 1 }}><Button soft label={t.cancel} onPress={onCancel} /></View>
            <View style={{ flex: 1 }}>
              <Button label={t.delete} color={c.danger} onPress={() => { if (route) { hapticTap(); onDelete(route); } }} />
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  backdrop: { backgroundColor: 'rgba(17,24,39,0.45)' },
  sheet: { width: '100%', maxWidth: 400, borderRadius: radius + 8, padding: 20, gap: 16 },
  bin: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  route: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius, padding: 16 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: 14, height: 14, borderRadius: 7 },
  line: { position: 'absolute', left: 6, top: 22, bottom: 22, width: 2 }, // joins the two dots
  mode: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  buttons: { flexDirection: 'row', gap: 10 },
});
