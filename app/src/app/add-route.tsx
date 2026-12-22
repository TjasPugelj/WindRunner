// "New route" screen: choose From and To, trains / buses / both and transfers, see what the card will look like, save it to the home screen.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ColorHeader } from '../components/ColorHeader';
import { BottomSpace } from '../components/ScreenEdges';
import { RouteCard } from '../components/RouteCard';
import { StopFields } from '../components/StopFields';
import { Button, EmptyState, ModeFilter, SectionTitle, TogglePill, type ModeFilterValue } from '../components/ui';
import type { Stop } from '../data/types';
import { routeKey, useFavourites, type FavRoute } from '../lib/favourites';
import { hapticTap } from '../lib/haptics';
import { useI18n } from '../lib/i18n';
import { useSettings } from '../lib/settings';
import { useNow } from '../lib/useNow';

export default function AddRouteScreen() {
  const { t } = useI18n();
  const { addRoute } = useFavourites();
  const now = useNow();
  const [from, setFrom] = useState<Stop | null>(null);
  const [to, setTo] = useState<Stop | null>(null);
  const [shows, setShows] = useState<ModeFilterValue>('all');
  const settings = useSettings();
  const [picked, setPicked] = useState<boolean | null>(null); // Transfers button; null = not touched, follow Settings
  const transfers = picked ?? settings.transfers;
  const same = !!from && from.id === to?.id;
  const route = useMemo<FavRoute | null>(
    () => (from && to && !same ? { from: from.id, to: to.id, ...(shows !== 'all' && { mode: shows }), ...(picked !== null && { transfers: picked }) } : null),
    [from, to, same, shows, picked],
  );

  return (
    <View style={{ flex: 1 }}>
      <ColorHeader title={t.newRoute}>
        <StopFields from={from} to={to} onChange={(f, tt) => { setFrom(f); setTo(tt); }} />
      </ColorHeader>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}>
        <SectionTitle>{t.routeShows}</SectionTitle>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <ModeFilter value={shows} onChange={setShows} allLabel={t.both} />
          <TogglePill on={transfers} label={t.transfers} icon="transit-transfer" onPress={() => { hapticTap(); setPicked(!transfers); }} />
        </View>
        {route ? (
          <>
            <SectionTitle>{t.preview}</SectionTitle>
            <RouteCard key={routeKey(route)} route={route} now={now} />
          </>
        ) : (
          <EmptyState icon="ticket-confirmation-outline" text={same ? t.sameStop : t.emptyRoutesText} />
        )}
        <Button
          label={t.save}
          icon="check"
          disabled={!route}
          onPress={() => {
            if (!route) return;
            hapticTap();
            addRoute(route);
            router.back();
          }}
        />
        <BottomSpace />
      </ScrollView>
    </View>
  );
}
