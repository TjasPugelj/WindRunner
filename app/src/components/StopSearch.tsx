// Search box + train/bus filter + result list. Before you type it offers your recent stops.
// Used by the stop picker of "New route"; the rows and shortcuts also by the connection search.
import { useMemo, useState, type ReactNode } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { provider } from '../data/provider';
import type { Stop } from '../data/types';
import { useFavourites } from '../lib/favourites';
import { useI18n } from '../lib/i18n';
import { font, radius, useTheme } from '../lib/theme';
import { BottomSpace } from './ScreenEdges';
import { Card, EmptyState, Icon, ModeFilter, ModeIcon, SectionTitle, T, type IconName, type ModeFilterValue } from './ui';

/** `header` draws the coloured panel around the search box. */
export function StopSearch({ onPick, header }: { onPick: (s: Stop) => void; header: (input: ReactNode) => ReactNode }) {
  const c = useTheme();
  const { t } = useI18n();
  const { addRecent } = useFavourites();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ModeFilterValue>('all');
  const typing = query.trim() !== '';

  // Re-run the search only when the text or filter changes.
  const results = useMemo(() => {
    const all = provider.searchStops(query, 80);
    return filter === 'all' ? all : all.filter((s) => s.townModes.includes(filter));
  }, [query, filter]);

  const pick = (s: Stop) => { addRecent(s.id); onPick(s); };

  const input = (
    <View style={[styles.inputBox, { backgroundColor: c.field }]}>
      <Icon name="magnify" size={22} color={c.muted} />
      <TextInput
        autoFocus
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => results[0] && pick(results[0])}
        placeholder={t.searchPlaceholder}
        placeholderTextColor={c.faint}
        selectionColor={c.link}
        cursorColor={c.link}
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel={t.searchStop}
        style={[styles.input, { color: c.text }]}
      />
      {query !== '' && (
        <Pressable onPress={() => setQuery('')} hitSlop={12} accessibilityRole="button" accessibilityLabel={t.close}>
          <Icon name="close-circle" size={20} color={c.faint} />
        </Pressable>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      {header(input)}
      {typing ? (
        <FlatList
          data={results}
          keyExtractor={(s) => s.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          ListHeaderComponent={<View style={{ marginBottom: 4 }}><ModeFilter value={filter} onChange={setFilter} /></View>}
          ListEmptyComponent={<EmptyState icon="map-marker-off-outline" text={t.noResults} />}
          ListFooterComponent={BottomSpace}
          renderItem={({ item }) => <StopRow stop={item} onPress={() => pick(item)} />}
        />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          <StopShortcuts onPick={pick} />
          <BottomSpace />
        </ScrollView>
      )}
    </View>
  );
}

/** The last few stops you picked, or a short hint when there are none yet. */
export function StopShortcuts({ onPick }: { onPick: (s: Stop) => void }) {
  const { t } = useI18n();
  const { recentStops } = useFavourites();
  const recent = recentStops.map((id) => provider.getStop(id)).filter((s): s is Stop => !!s);
  if (!recent.length) return <EmptyState icon="map-marker" text={t.startTyping} />;
  return (
    <>
      <SectionTitle>{t.recentStops}</SectionTitle>
      {recent.map((s) => <StopRow key={s.id} stop={s} onPress={() => onPick(s)} icon="history" />)}
    </>
  );
}

/** One stop in a list: mode icons + name, and for a town name the other stations it covers. */
export function StopRow({ stop, onPress, icon = 'chevron-right' }: {
  stop: Stop; onPress: () => void; icon?: IconName;
}) {
  const c = useTheme();
  const { t } = useI18n();
  return (
    <Card onPress={onPress} style={{ paddingVertical: 12 }}>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {stop.townModes.map((m) => <ModeIcon key={m} mode={m} size={28} />)}
      </View>
      <View style={{ flex: 1 }}>
        <T bold style={{ fontSize: 16 }} numberOfLines={2}>{stop.name}</T>
        {stop.includes.length > 0 && (
          <T style={{ fontSize: 13, color: c.muted }} numberOfLines={1}>{t.alsoCovers(stop.includes.join(', '))}</T>
        )}
      </View>
      <Icon name={icon} size={20} color={c.faint} />
    </Card>
  );
}

const styles = StyleSheet.create({
  inputBox: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 54,
    borderRadius: radius - 2,
  },
  input: { flex: 1, minWidth: 0, fontSize: 17, paddingVertical: 0, height: '100%', fontFamily: font.uiBold },
  list: { padding: 16, gap: 8, paddingBottom: 40 },
});
