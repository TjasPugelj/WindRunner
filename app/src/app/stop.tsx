// Departures board for one stop:  /stop?id=<stop name>   (opened by tapping a stop of a trip)
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { ColorHeader } from '../components/ColorHeader';
import { BottomSpace } from '../components/ScreenEdges';
import { DepartureRow } from '../components/DepartureRow';
import { WhenBar } from '../components/WhenBar';
import { EmptyState, ModeFilter, modesFor, type ModeFilterValue } from '../components/ui';
import { provider } from '../data/provider';
import type { Departure } from '../data/types';
import { useI18n } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { useLiveVersion } from '../lib/useLiveVersion';
import { useNow } from '../lib/useNow';

export default function StopScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const stop = provider.getStop(id);
  const c = useTheme();
  const { t } = useI18n();
  const now = useNow();
  const live = useLiveVersion();

  // null = today (follows midnight) / from now on (follows the clock)
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const [from, setFrom] = useState<number | null>(null);
  const [filter, setFilter] = useState<ModeFilterValue>('all');
  const [deps, setDeps] = useState<Departure[] | null>(null);

  const day = pickedDay ?? now.day;
  const isToday = day === now.day;
  const fromMin = from ?? (isToday ? now.min : 0);

  // Load departures whenever stop, time or filter changes, or new delays arrive.
  useEffect(() => {
    let cancelled = false;
    provider.getDepartures(id, day, fromMin, { modes: modesFor(filter), limit: 400 }).then((d) => {
      if (!cancelled) setDeps(d);
    });
    return () => { cancelled = true; };
  }, [id, day, fromMin, filter, live]);

  if (!stop) {
    return (
      <View style={{ flex: 1 }}>
        <ColorHeader title={t.departures} color={c.board} />
        <EmptyState icon="map-marker-off-outline" text={t.noResults} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ColorHeader title={stop.name} color={c.board}>
        <WhenBar day={day} from={from} now={now} onChange={(d, f) => { setPickedDay(d === now.day ? null : d); setFrom(f); }} />
      </ColorHeader>
      <FlatList
        // a new day or time starts at the top of the list again
        key={`${day}:${from}`}
        contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: 40 }}
        ListHeaderComponent={
          // the filter only makes sense where both buses and trains stop
          stop.modes.length > 1 ? <View style={{ marginBottom: 4 }}><ModeFilter value={filter} onChange={setFilter} /></View> : undefined
        }
        data={deps ?? []}
        keyExtractor={(d) => d.key}
        initialNumToRender={9}
        ListEmptyComponent={deps ? <EmptyState icon="sleep" text={provider.hasService(day) ? t.noDepartures : t.noService} /> : undefined}
        ListFooterComponent={BottomSpace}
        renderItem={({ item }) => (
          <DepartureRow
            dep={item}
            minutesAway={isToday ? item.time + Math.max(0, item.delayMinutes ?? 0) - now.min : null}
            onPress={() => router.push({
              pathname: '/trip',
              params: { ref: item.tripRef, highlight: stop.name, day: String(day), delay: String(item.delayMinutes ?? 0) },
            })}
          />
        )}
      />
    </View>
  );
}
