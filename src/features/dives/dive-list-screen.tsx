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
// does in Mail. What is around the list is dive-list-chrome.tsx's.
import { usePathname, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { ADD_DIVE_IN_HEADER, AddDiveButton } from '@/components/add-dive-button';
import { DiveListSkeleton, DiveListView } from '@/components/dive-list-view';
import { DiveSelectionBar } from '@/components/dive-selection-bar';
import { DiveSelectionRow } from '@/components/dive-selection-row';
import type { HeaderActionProps } from '@/components/header-action';
import type { HeaderMenuItem } from '@/components/header-menu';
import { ActionRow, Section } from '@/components/native-rows';
import { StatusView } from '@/components/status-view';
import { BulkActions, BulkEditor } from './bulk-editor';
import { DiveListChrome } from './dive-list-chrome';
import { useDiveSelection } from './use-dive-selection';
import { MatchMedia } from '@/features/dives/match-media';
import { alertFailure } from '@/lib/alerts';
import { photos } from '@/lib/dive-photos';
import { useDiveMerge } from '@/features/dives/use-dive-merge';
import { SurfaceGfCardView } from '@/features/surface-gf/surface-gf-card';
import { useSurfaceGfCard } from '@/features/surface-gf/use-surface-gf';
import { useRunTripAction, useTripActions } from '@/features/dives/use-trip-actions';
import { operationSucceeded } from '@/lib/haptics';
import { filteredIds } from '@/models/bulk-edit';
import type { DiveSummary } from '@/models';
import { openDiveId as openDiveIdOf } from '@/models/adaptive-layout';
import { errorText } from '@/models/errors';
import {
  buildDiveSearchIndex,
  groupDivesByTrip,
  searchDives,
  searchResultsText,
} from '@/models/dive-list';
import { adjacentTripsByDive, formatDiveIds, tripActionsFor } from '@/models/trips';
import { useDives, useLogbook, useTrips } from '@/queries/logbook';
import { useDeleteDive } from '@/queries/logbook-mutations';
import { useUnits } from '@/queries/settings';
import { t } from '@/i18n';

function selectedTitle(count: number): string {
  return count === 0 ? t('diveList.selectDives') : t('diveList.selected', { count });
}

export function DiveListScreen({ pane = false }: { pane?: boolean }) {
  const router = useRouter();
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

  const surfaceGf = useSurfaceGfCard();
  const selection = useDiveSelection(dives);
  const selecting = selection.mode !== 'off';

  const onTripAction = useRunTripAction();

  const [matching, setMatching] = useState(false);
  const openDownload = useCallback(() => router.push('/dives/download'), [router]);
  const openAdd = useCallback(() => router.push('/dives/add'), [router]);
  // One button for the ways a dive gets into the log from here, so that the header
  // keeps room for Select and undo.
  const waysToAdd = useMemo<HeaderMenuItem[]>(
    () => [
      { label: t('diveList.addManually'), icon: 'square.and.pencil', onPress: openAdd },
      { label: t('common.downloadFromComputer'), icon: 'arrow.down.circle', onPress: openDownload },
      ...(photos && dives.length > 0
        ? [{
            label: t('dive.media.bulk'),
            icon: 'photo.on.rectangle' as const,
            onPress: () => setMatching(true),
          }]
        : []),
    ],
    [openAdd, openDownload, dives.length],
  );
  const addAction: HeaderActionProps = {
    label: t('diveList.addDive'),
    icon: 'plus',
    menu: [{ items: waysToAdd }],
  };

  const [query, setQuery] = useState('');
  const searchIndex = useMemo(() => buildDiveSearchIndex(dives), [dives]);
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
          operationSucceeded();
        } catch (error) {
          alertFailure(t('alerts.deleteFailed'), error);
        }
      })();
    },
    [deleteDive, openDiveId, router],
  );

  const chrome = { pane, query, onQueryChange: setQuery };
  const statisticsAction: HeaderActionProps = {
    label: t('nav.statistics'),
    icon: 'chart.bar',
    onPress: () => router.push('/statistics'),
  };

  if (logbook.isError) {
    return (
      <StatusView
        kind="error"
        title={t('diveList.openFailed')}
        description={errorText(logbook.error)}
        systemImage="exclamationmark.triangle"
        actionLabel={t('common.tryAgain')}
        onAction={() => void logbook.refetch()}
      />
    );
  }

  // The dive query only starts once the logbook is in, so it is still pending
  // for a moment after; without waiting for it the empty state would flash.
  if (!logbook.isSuccess || divesQuery.isPending) {
    return (
      <DiveListChrome {...chrome} search>
        <DiveListSkeleton />
      </DiveListChrome>
    );
  }

  if (dives.length === 0) {
    // The last dive may just have been deleted, and that undoes too.
    return (
      <DiveListChrome {...chrome} history actions={[addAction, statisticsAction]}>
        <StatusView
          kind="empty"
          title={t('common.noDivesYet')}
          description={t('diveList.emptyDetail')}
          systemImage="water.waves"
          actionLabel={t('common.downloadFromComputer')}
          onAction={openDownload}
          secondaryActionLabel={t('diveList.addManually')}
          onSecondaryAction={openAdd}
        />
      </DiveListChrome>
    );
  }

  // Only reachable while searching: the log itself has dives at this point.
  if (matches.length === 0 && !selecting) {
    return (
      <DiveListChrome {...chrome} search>
        <StatusView
          kind="empty"
          title={t('diveList.noMatches')}
          description={t('diveList.noMatch', { query: query.trim() })}
          systemImage="magnifyingglass"
        />
      </DiveListChrome>
    );
  }

  // The navigation bar of iOS, which has room for icons, and which the list lies under.
  const underBar = process.env.EXPO_OS === 'ios' && !pane;
  const headerActions: HeaderActionProps[] = selecting
    ? [
        ...(underBar
          ? [
              {
                label: t('common.edit'),
                icon: 'pencil' as const,
                disabled: selection.dives.length === 0,
                onPress: selection.edit,
              },
            ]
          : []),
        { label: t('common.done'), done: true, onPress: selection.clear },
      ]
    : [
        ...(ADD_DIVE_IN_HEADER || pane ? [addAction] : []),
        statisticsAction,
        { label: t('common.select'), onPress: () => selection.select() },
      ];
  const SelectionTripActions = pane ? DiveSelectionRow : DiveSelectionBar;

  const found = filteredIds(matches);
  const selectFound = () => selection.select(found);
  const hidden = selection.dives.filter((dive) => !found.has(dive.id)).length;
  // Under the navigation bar "Select all" is the first row of the list and not above it: iOS
  // draws the bar's large title into the list, and it is cut off with a list that begins
  // further down.
  const listHeader =
    selecting && underBar ? (
      <Section footer={hidden > 0 ? t('bulk.hidden', { count: hidden }) : undefined}>
        <ActionRow label={t('bulk.select', { count: found.size })} onPress={selectFound} />
      </Section>
    ) : surfaceGf && !searching && !selecting ? (
      <SurfaceGfCardView card={surfaceGf} onOpen={() => router.push('/dives/surface-gf')} />
    ) : undefined;

  return (
    <DiveListChrome
      {...chrome}
      search
      title={selecting ? selectedTitle(selection.dives.length) : undefined}
      history={!selecting}
      actions={headerActions}
    >
      {matching && <MatchMedia close={() => setMatching(false)} />}
      {selection.mode === 'editing' && (
        <BulkEditor
          all={dives}
          selected={selection.dives}
          stamp={selection.stamp}
          close={selection.closeEditor}
          done={selection.clear}
        />
      )}
      {selecting && !underBar && (
        <BulkActions
          selected={selection.dives.length}
          hidden={hidden}
          found={found.size}
          select={selectFound}
          edit={selection.edit}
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
        selectedIds={selection.mode === 'off' ? null : selection.ids}
        onToggleDive={selection.toggle}
        onStartSelecting={(id) => selection.select([id])}
        mergeActions={(dive) => diveMerge.actionsFor(dive.id)}
        onMergeAction={(dive, action) => diveMerge.confirmMerge(dive.id, action)}
        openDiveId={openDiveId}
        header={listHeader}
      />
      {!selecting && !pane ? <AddDiveButton items={waysToAdd} /> : null}
      {selecting ? (
        <SelectionTripActions
          dives={selection.dives}
          onNewTrip={() =>
            tripActions.createTrip(selection.dives, (trip) =>
              router.push(`/dives/trip/${trip.id}`),
            )
          }
          onAddToTrip={() =>
            router.push(
              `/dives/trip/pick?diveIds=${formatDiveIds(selection.dives.map((dive) => dive.id))}`,
            )
          }
          onRemoveFromTrip={() => tripActions.removeFromTrip(selection.dives)}
        />
      ) : null}
    </DiveListChrome>
  );
}
