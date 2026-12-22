// AI-generated (Claude)
// The dive list.
//
// The screen owns no data: it renders whatever the module answered on the last
// read, grouped by the presentation model, and shows the loading / empty /
// error placeholders around it. Deleting from the list (a swipe on iOS) does not
// ask: it undoes, and the toast says so (see src/lib/logbook-history.ts).
//
// Trips are reached from here too: a section header opens its trip, a row's swipe
// or long press offers the trip actions, and "Select" marks several dives to
// group or move at once. A selection lasts until the log changes - which is what
// finishing one of those actions does, wherever it was finished.
//
// A long press on a row can also merge the dive with a neighbour. The list stays
// where it is afterwards, with the merged dive in place of the two.
//
// The header search bar narrows the list by site, trip, buddy, dive guide,
// dive number or date (see searchDives); while a query is typed, the list says
// how many dives it kept.
//
// On a tablet the same screen is the sidebar (`pane`), beside the stack rather than
// in it: a dive opens next to the list and replaces the one before it, as a message
// does in Mail. It gets no navigation bar there, so it draws the bar's contents
// itself, see components/pane-header.tsx.
import { Stack, usePathname, useRouter } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { Alert, View } from 'react-native';

import { ADD_DIVE_IN_HEADER, AddDiveButton } from '@/components/add-dive-button';
import { DiveListSkeleton, DiveListView } from '@/components/dive-list-view';
import { DiveSelectionBar } from '@/components/dive-selection-bar';
import { DiveSelectionRow } from '@/components/dive-selection-row';
import { HeaderActions, type HeaderActionProps } from '@/components/header-action';
import { PaneHeader } from '@/components/pane-header';
import { StatusView } from '@/components/status-view';
import { BulkActions, BulkEditor } from './bulk-editor';
import { MatchMedia } from '@/features/dives/match-media';
import { photos } from '@/lib/dive-photos';
import { useMediaCounts } from '@/features/dives/use-media-counts';
import { useDiveMerge } from '@/features/dives/use-dive-merge';
import { SurfaceGfCardView } from '@/features/surface-gf/surface-gf-card';
import { useSurfaceGf } from '@/features/surface-gf/use-surface-gf';
import { useTripActions } from '@/features/dives/use-trip-actions';
import { useTheme } from '@/hooks/use-theme';
import { operationFailed, operationSucceeded, selectionChanged } from '@/lib/haptics';
import type { BulkSession } from '@/models/bulk-review';
import { filteredIds } from '@/models/bulk-edit';
import { flush, logbookRevision } from '@/lib/logbook-persist';
import type { DiveSummary } from '@/models';
import { openDiveId as openDiveIdOf } from '@/models/adaptive-layout';
import { describeError, formatErrorLine } from '@/models/errors';
import {
  buildDiveSearchIndex,
  groupDivesByTrip,
  searchDives,
  searchResultsText,
} from '@/models/dive-list';
import {
  adjacentTripsByDive,
  formatDiveIds,
  tripActionsFor,
  type TripAction,
} from '@/models/trips';
import { surfaceGfCard } from '@/models/surface-gf';
import { useDives, useLogbook, useTrips } from '@/queries/logbook';
import { useDeleteDive } from '@/queries/logbook-mutations';
import { useUnits } from '@/queries/settings';
import { useSurfaceGfSettings } from '@/queries/surface-gf';
import { t } from '@/i18n';

function selectedTitle(count: number): string {
  return count === 0 ? t('diveList.selectDives') : t('diveList.selected', { count });
}

export function DiveListScreen({ pane = false }: { pane?: boolean }) {
  const router = useRouter();
  const theme = useTheme();
  const pathname = usePathname();
  const openDiveId = pane ? openDiveIdOf(pathname) : undefined;
  const logbook = useLogbook();
  const divesQuery = useDives();
  const dives = useMemo(() => divesQuery.data ?? [], [divesQuery.data]);
  const units = useUnits();
  const deleteDive = useDeleteDive();
  const tripsQuery = useTrips();
  const trips = useMemo(() => tripsQuery.data ?? [], [tripsQuery.data]);
  const tripActions = useTripActions();
  const diveMerge = useDiveMerge();

  const adjacent = useMemo(() => adjacentTripsByDive(dives, trips), [dives, trips]);

  // The live surface GF after the latest dive, at the top of the list until the
  // tissues are clean. A latest dive further back than any series reaches is
  // not even computed.
  const surface = useSurfaceGf({ skipStale: true });
  const { plannedEntryMs } = useSurfaceGfSettings();
  const card = useMemo(
    () =>
      surface.timeline
        ? surfaceGfCard(surface.timeline, surface.now, { gfHigh: surface.gfHigh, plannedEntryMs })
        : null,
    [surface.timeline, surface.now, surface.gfHigh, plannedEntryMs],
  );
  const openSurfaceGf = useCallback(() => router.push('/dives/surface-gf'), [router]);

  // Kept with the dive list it was made on: a selection over a list that has
  // since changed would act on dives the user no longer sees marked. That also
  // ends selection mode once the picker has moved the dives.
  const [selection, setSelection] = useState<{
    ids: ReadonlySet<number>;
    editor?: BulkSession;
    of: readonly DiveSummary[];
  } | null>(null);
  const selectedIds = selection?.of === dives ? selection.ids : null;
  const selectedDives = useMemo(
    () => (selectedIds ? dives.filter((dive) => selectedIds.has(dive.id)) : []),
    [dives, selectedIds],
  );

  const toggleDive = useCallback(
    (id: number) => {
      const ids = new Set(selectedIds);
      if (!ids.delete(id)) {
        ids.add(id);
      }
      selectionChanged();
      setSelection({ ids, of: dives });
    },
    [dives, selectedIds],
  );

  const openPicker = useCallback(
    (ids: readonly number[]) => {
      router.push(`/dives/trip/pick?diveIds=${formatDiveIds(ids)}`);
    },
    [router],
  );

  const onTripAction = useCallback(
    (dive: DiveSummary, action: TripAction) => {
      switch (action.kind) {
        case 'open':
          router.push(`/dives/trip/${action.tripId}`);
          break;
        case 'pick':
          openPicker([dive.id]);
          break;
        case 'add':
          tripActions.addToTrip([dive], action.tripId);
          break;
        case 'new':
          tripActions.createTrip([dive], (trip) => router.push(`/dives/trip/${trip.id}`));
          break;
        case 'remove':
          tripActions.removeFromTrip([dive]);
          break;
      }
    },
    [openPicker, router, tripActions],
  );

  const [matching, setMatching] = useState(false);
  const openDownload = useCallback(() => router.push('/dives/download'), [router]);
  const openAdd = useCallback(() => router.push('/dives/add'), [router]);
  const openStatistics = useCallback(() => router.push('/statistics'), [router]);
  // One button for the ways a dive gets into the log from here, so that the header
  // keeps room for Select and undo.
  const addAction = useMemo<HeaderActionProps>(
    () => ({
      label: t('ui.addDive'),
      icon: 'plus',
      items: [
        { label: t('diveList.addManually'), icon: 'square.and.pencil', onPress: openAdd },
        { label: t('ui.downloadFromDiveComputer'), icon: 'arrow.down.circle', onPress: openDownload },
        ...(photos && dives.length > 0
          ? [{
              label: t('dive.media.bulk'),
              icon: 'photo.on.rectangle' as const,
              onPress: () => setMatching(true),
            }]
          : []),
      ],
    }),
    [openAdd, openDownload, dives.length],
  );

  const [query, setQuery] = useState('');
  // Enrich only the displayed rows so arriving counts keep multi-selection intact.
  const displayDives = useMediaCounts(dives, divesQuery.dataUpdatedAt);
  const searchIndex = useMemo(() => buildDiveSearchIndex(displayDives), [displayDives]);
  const searching = query.trim() !== '';
  const matches = useMemo(() => searchDives(searchIndex, query), [searchIndex, query]);
  const sections = useMemo(() => groupDivesByTrip(matches), [matches]);

  // Beside the list, a dive takes the place of whatever the detail showed. The
  // first dive after the placeholder does not animate in or offer a way back: see
  // the options in (tabs)/dives/_layout.tsx.
  const onSelectDive = useCallback(
    (id: number) => {
      if (id === openDiveId) {
        return;
      }
      if (pane && router.canDismiss()) {
        router.dismissAll();
      }
      router.push(`/dives/${id}`);
    },
    [openDiveId, pane, router],
  );

  const onDeleteDive = useCallback(
    (dive: DiveSummary) => {
      // Nothing else would close it: on a phone the dive is not on screen to delete
      // from the list.
      if (dive.id === openDiveId && router.canDismiss()) {
        router.dismissAll();
      }
      void (async () => {
        try {
          await deleteDive.mutateAsync(dive.id);
          // Same as the editor: a force-quit right after must still find the
          // dive gone from disk.
          await flush();
          operationSucceeded();
        } catch (error) {
          operationFailed();
          Alert.alert(t('alerts.deleteFailed'), formatErrorLine(describeError(error)));
        }
      })();
    },
    [deleteDive, openDiveId, router],
  );

  const chrome = (
    body: ReactNode,
    {
      search = false,
      title = t('nav.dives'),
      actions,
      history = false,
    }: { search?: boolean; title?: string; actions?: HeaderActionProps[]; history?: boolean },
  ) =>
    pane ? (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <PaneHeader
          title={title}
          actions={actions ?? []}
          history={history}
          search={
            search || query !== ''
              ? { value: query, onChangeText: setQuery, placeholder: t('ui.siteBuddyDate') }
              : undefined
          }
        />
        {body}
      </View>
    ) : (
      <>
        {/* Spelled out because a window narrowed from the split comes back from the
            placeholder's options, see (tabs)/dives/index.tsx. */}
        <Stack.Screen options={{ title, headerLargeTitle: true }} />
        {/* Also shown over the loading skeleton: the search field makes the navigation
            bar taller, so adding it only once the dives are in would shift the list. */}
        {search ? (
          <Stack.SearchBar
            placeholder={t('ui.siteBuddyDate')}
            textColor={theme.text}
            hintTextColor={theme.textSecondary}
            headerIconColor={theme.text}
            autoCapitalize="none"
            onChangeText={(event) => setQuery(event.nativeEvent.text)}
            onCancelButtonPress={() => setQuery('')}
          />
        ) : null}
        {actions ? <HeaderActions actions={actions} history={history} /> : null}
        {body}
      </>
    );

  if (logbook.isError) {
    return (
      <StatusView
        kind="error"
        title={t('ui.theLogbookCouldNotBeOpened')}
        description={formatErrorLine(describeError(logbook.error))}
        systemImage="exclamationmark.triangle"
        actionLabel={t('ui.tryAgain')}
        onAction={() => void logbook.refetch()}
      />
    );
  }

  // The dive query only starts once the logbook is in, so it is still pending
  // for a moment after; without waiting for it the empty state would flash.
  if (!logbook.isSuccess || divesQuery.isPending) {
    return chrome(<DiveListSkeleton />, { search: true });
  }

  if (dives.length === 0) {
    // The last dive may just have been deleted, and that undoes too.
    return chrome(
      <StatusView
        kind="empty"
        title={t('ui.noDivesYet')}
        description={t('ui.downloadThemFromYourDiveComputer')}
        systemImage="water.waves"
        actionLabel={t('ui.downloadFromDiveComputer')}
        onAction={openDownload}
        secondaryActionLabel={t('diveList.addManually')}
        onSecondaryAction={openAdd}
      />,
      {
        actions: [addAction, { label: t('nav.statistics'), icon: 'chart.bar', onPress: openStatistics }],
        history: true,
      },
    );
  }

  // Only reachable while searching: the log itself has dives at this point.
  if (matches.length === 0 && !selectedIds) {
    return chrome(
      <StatusView
        kind="empty"
        title={t('ui.noMatchingDives')}
        description={t('diveList.noMatch', { query: query.trim() })}
        systemImage="magnifyingglass"
      />,
      { search: true },
    );
  }

  const toolbarEdit = process.env.EXPO_OS === 'ios' && !pane;
  const startEditing = () => {
    if (selection && selectedDives.length) {
      const { session, revision } = logbookRevision();
      setSelection({ ...selection, editor: { session, revision } });
    }
  };
  const selectionActions = {
    dives: selectedDives,
    onNewTrip: () =>
      tripActions.createTrip(selectedDives, (trip) => router.push(`/dives/trip/${trip.id}`)),
    onAddToTrip: () => openPicker(selectedDives.map((dive) => dive.id)),
    onRemoveFromTrip: () => tripActions.removeFromTrip(selectedDives),
  };

  return chrome(
    <>
      {matching && <MatchMedia close={() => setMatching(false)} />}
      {selectedIds && selection?.editor && selectedDives.length > 0 && (
        <BulkEditor
          all={dives}
          selected={selectedDives}
          session={selection.editor}
          close={() => setSelection({ ...selection, editor: undefined })}
          done={() => setSelection(null)}
        />
      )}
      {selectedIds && (
        <BulkActions
          edit={toolbarEdit ? undefined : startEditing}
          pane={pane}
          selected={selectedDives}
          matches={matches}
          select={() => setSelection({ ids: filteredIds(matches), of: dives })}
        />
      )}
      <DiveListView
        sections={sections}
        units={units}
        onSelectDive={onSelectDive}
        onDeleteDive={onDeleteDive}
        resultsText={searching ? searchResultsText(matches.length, dives.length) : undefined}
        onOpenTrip={(tripId) => router.push(`/dives/trip/${tripId}`)}
        tripActions={(dive) => tripActionsFor(dive, adjacent.get(dive.id))}
        onTripAction={onTripAction}
        selectedIds={selectedIds}
        onToggleDive={toggleDive}
        onStartSelecting={(id) => setSelection({ ids: new Set([id]), of: dives })}
        mergeActions={(dive) => diveMerge.actionsFor(dive.id)}
        onMergeAction={(dive, action) => diveMerge.confirmMerge(dive.id, action)}
        openDiveId={openDiveId}
        header={
          card && !searching && !selectedIds ? (
            <SurfaceGfCardView card={card} onOpen={openSurfaceGf} />
          ) : undefined
        }
      />
      {!selectedIds && !pane && addAction.items ? <AddDiveButton items={addAction.items} /> : null}
      {selectedIds ? (
        pane ? (
          <DiveSelectionRow {...selectionActions} />
        ) : (
          <DiveSelectionBar {...selectionActions} />
        )
      ) : null}
    </>,
    {
      search: true,
      title: selectedIds ? selectedTitle(selectedIds.size) : t('nav.dives'),
      history: !selectedIds,
      actions: selectedIds
        ? [
            ...(toolbarEdit
              ? [{
                  label: t('ui.edit'),
                  icon: 'pencil' as const,
                  disabled: !selectedDives.length,
                  onPress: startEditing,
                }]
              : []),
            { label: t('ui.done'), done: true, onPress: () => setSelection(null) },
          ]
        : [
            ...(ADD_DIVE_IN_HEADER || pane ? [addAction] : []),
            { label: t('nav.statistics'), icon: 'chart.bar', onPress: openStatistics },
            { label: t('ui.select'), onPress: () => setSelection({ ids: new Set(), of: dives }) },
          ],
    },
  );
}
