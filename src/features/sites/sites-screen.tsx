// AI-generated (Claude)
// Dive sites: a map with a list of them in a sheet over it, the way into one site,
// and the way to a new site.
//
// The list and the map (Apple Maps on iOS, MapLibre on Android) are one screen, as in
// Maps, and the sheet's search narrows both. This screen only picks the body and owns the
// header; the map, the sheet and its rows are their own components.
import { Stack, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, Text, View } from 'react-native';

import { HeaderActions } from '@/components/header-action';
import { useHistoryItems } from '@/components/header-menu';
import { MapSheet, type MapSheetHandle } from '@/components/map-sheet';
import { SearchField } from '@/components/search-field';
import { SitesMap } from '@/components/sites-map';
import { SsiSiteBrowser } from '@/features/ssi/ssi-site-browser';
import { StatusView } from '@/components/status-view';
import { Spacing } from '@/constants/theme';
import { SiteRowView } from './site-row';
import { useTheme } from '@/hooks/use-theme';
import { useUserLocation } from '@/hooks/use-user-location';
import { createMapViewport } from '@/models/map-viewport';
import { NEARBY_ZOOM } from '@/models/map-camera';
import { searchSites, sortSitesByName, toSiteRow } from '@/models/site-list';
import { useLogbook, useSites } from '@/queries/logbook';
import { t } from '@/i18n';

export function SitesScreen() {
  const logbook = useLogbook();
  const { data: sites = [] } = useSites();
  const router = useRouter();
  const historyItems = useHistoryItems();
  const [source, setSource] = useState<'logbook' | 'ssi'>('logbook');
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const sheet = useRef<MapSheetHandle>(null);
  const matches = useMemo(() => searchSites(sites, query), [sites, query]);
  const rows = useMemo(() => sortSitesByName(matches).map(toSiteRow), [matches]);
  // Owned here so the viewport survives switching between both kinds of site.
  const [viewport] = useState(createMapViewport);
  const { locate, locating, locationGranted } = useUserLocation();

  const goToMyLocation = async () => {
    const here = await locate();
    if (!here) return;
    viewport.move({ latitude: here.lat, longitude: here.lon, zoom: NEARBY_ZOOM });
  };

  const openNew = () => router.push('/sites/new');
  const openSite = (uuid: number) => {
    // The sheet's search field would otherwise bring it back over the site's screen.
    Keyboard.dismiss();
    router.push(`/sites/${uuid}`);
  };

  const header = (
    <>
      {/* A large title has no scroll view to collapse into over a map. The search bar is
          the SSI browser's, which this header takes turns with. */}
      <Stack.Screen
        options={{
          title: t('nav.sites'),
          headerTransparent: Platform.OS === 'ios',
          headerLargeTitle: false,
          headerSearchBarOptions: undefined,
        }}
      />
      <HeaderActions
        actions={[
          {
            label: t('sitesScreen.options'),
            icon: 'line.3.horizontal.decrease',
            menu: [
              {
                items: [
                  { label: t('sitesScreen.mySites'), selected: true, onPress: () => undefined },
                  { label: t('sitesScreen.ssiSites'), onPress: () => setSource('ssi') },
                ],
              },
              ...(historyItems.length > 0 ? [{ items: historyItems }] : []),
            ],
          },
          ...(sites.length > 0
            ? [
                {
                  label: t('sitesScreen.myLocation'),
                  icon: locating ? ('location.fill' as const) : ('location' as const),
                  onPress: () => void goToMyLocation(),
                },
              ]
            : []),
          { label: t('sitesScreen.newSite'), icon: 'plus', onPress: openNew },
        ]}
      />
    </>
  );

  const body = !logbook.isSuccess ? (
    <StatusView kind="loading" title={t('common.openingLogbook')} />
  ) : sites.length === 0 ? (
    <StatusView
      kind="empty"
      title={t('sitesScreen.empty')}
      description={t('sitesScreen.emptyDetail')}
      systemImage="mappin.slash"
      actionLabel={t('nav.newSite')}
      onAction={openNew}
    />
  ) : (
    <View style={styles.mapArea}>
      <SitesMap
        sites={matches}
        onSelectSite={openSite}
        viewport={viewport}
        showsUserLocation={locationGranted}
      />
      <MapSheet
        ref={sheet}
        header={
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={t('sitesScreen.search')}
            onFocus={() => sheet.current?.expand()}
            tint={`${theme.textSecondary}26`}
          />
        }
        data={rows}
        keyExtractor={(row) => String(row.uuid)}
        renderItem={({ item }) => (
          <SiteRowView row={item} onPress={() => openSite(item.uuid)} />
        )}
        ListEmptyComponent={
          <Text style={[styles.noMatches, { color: theme.textSecondary }]}>
            {t('sitesScreen.noMatch')}
          </Text>
        }
      />
    </View>
  );

  if (source === 'ssi')
    return (
      <SsiSiteBrowser
        viewport={viewport}
        onOpenSite={(site) => router.push(`/sites/ssi-site/${site.id}`)}
        onMySites={() => setSource('logbook')}
      />
    );
  return (
    <>
      {header}
      {body}
    </>
  );
}

const styles = StyleSheet.create({
  mapArea: {
    flex: 1,
  },
  noMatches: {
    fontSize: 15,
    textAlign: 'center',
    padding: Spacing.four,
  },
});
