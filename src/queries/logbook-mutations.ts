// AI-generated (Claude)
// Changing the logbook.
//
// Every mutation applies the change in the module, tells the cache what it
// invalidated and schedules a save - the SSRF file is the source of truth, so
// nothing is a change until it is on disk. Invalidation is wholesale on purpose
// (`['log','data']`, not one key): the module owns the divelog, so the only
// honest thing the cache can do after a mutation is re-read it.
//
// The load-shaped mutations go further and *reset* the derived subtree instead
// of invalidating it, because dive ids are process-local and a cached
// ['log','data','dive',7] would survive pointing at a different dive.
//
// Anything that changes the divelog first waits for the working logbook to be
// loaded (`ensureLogbookLoaded` / `settleLogbook`). The module holds a single
// divelog, so a change made while the initial load is still in flight is
// overwritten the moment that load lands - and it is not saved either, because
// the same load is what points the persist target at the logbook file.

import {
  useMutation,
  useQueryClient,
  type QueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';

import {
  addDivesToTrip,
  createTrip,
  dcDownloadAccept,
  deleteDive,
  deleteDiveSite,
  exportDiveCSV,
  importFile,
  withLogbookReplacement,
  makeFirstDiveComputer,
  mergeDives,
  removeDivesFromTrip,
  addDive,
  savePlan,
  saveToXML,
  ungroupDives,
  updateDive,
  updateTrip,
  upsertDiveSite,
} from '../../modules/ssrf-core/src';
import type {
  CsvExportOptions,
  DeleteDiveResult,
  Dive,
  DivePatch,
  DiveSiteInput,
  ImportResult,
  NewDiveInput,
  MergeResult,
  PlanInput,
  SavePlanResult,
  RemoveFromTripResult,
  Trip,
  TripPatch,
} from '@/models';
import { File } from 'expo-file-system';
import { uuid } from 'expo';
import { snapshot } from '@/lib/portable';
import { t } from '@/i18n';
import {
  ensureLogbook,
  equipmentBook,
  isBackup,
  exportBackup,
  InvalidBackupError,
  storageQueue,
  restore,
} from '@/lib/logbook-file';
import { commitBulk } from '@/lib/bulk-write';
import type { BulkReview } from '@/models/bulk-review';
import { assignReviewed, type GearReview } from '@/lib/dive-changes';
import {
  flush,
  recordRemovedDives,
  schedulePersist,
  setPersistTarget,
} from '@/lib/logbook-persist';
import { recordMerge } from '@/lib/merged-dives';
import { queryKeys } from '@/lib/query-keys';
import { ensureLogbookLoaded, settleLogbook, type Logbook } from '@/queries/logbook';

// Call synchronously at the native boundary, before React Query or UI callbacks run.
function changed<T>(result: T): T {
  schedulePersist();
  return result;
}

/** After an edit: re-read everything derived, leaving the load itself alone. */
function invalidateData(client: QueryClient): Promise<void> {
  return client.invalidateQueries({ queryKey: queryKeys.logData() });
}

/**
 * After a load or merge: drop every id-bearing answer that belonged to the old
 * divelog. Reset rather than removed: `removeQueries` only empties the cache, so
 * a mounted screen (the dive list sits in its tab the whole time) keeps showing
 * what it last read until something else re-renders it. A reset clears the data
 * just the same and refetches whatever is on screen.
 */
export function resetData(client: QueryClient): Promise<void> {
  return client.resetQueries({ queryKey: queryKeys.logData() });
}

/**
 * After a load: point the cache at the new logbook and reset everything read
 * out of the old one. The root key is set rather than invalidated so that
 * nothing re-runs `loadFromXML` behind this.
 */
export async function adoptLogbook(client: QueryClient, logbook: Logbook): Promise<void> {
  setPersistTarget(logbook.path);
  client.setQueryData(queryKeys.log(), logbook);
  await resetData(client);
}

export function useUpdateDive(): UseMutationResult<Dive, Error, { id: number; patch: DivePatch }> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }) => changed(updateDive(id, patch)),
    onSuccess: async () => {
      await invalidateData(client);
    },
  });
}

/**
 * Adds a dive by hand. Written at once, as the screen it was made on is closing.
 */
export function useAddDive(): UseMutationResult<Dive, Error, NewDiveInput> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: NewDiveInput) => {
      // As an import: it must not land in a logbook still being loaded.
      await ensureLogbookLoaded(client);
      return changed(addDive(input));
    },
    onSuccess: async () => {
      await invalidateData(client);
      await flush();
    },
  });
}

/**
 * Removes a dive. The dive's own cache entries are *removed* rather than
 * invalidated: nothing can answer for that id any more, so a refetch behind the
 * closing screen would only come back as "no dive with id".
 */
export function useDeleteDive(): UseMutationResult<DeleteDiveResult, Error, number> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const result = changed(deleteDive(id));
      recordRemovedDives([id]);
      return result;
    },
    onSuccess: async (_result, id) => {
      client.removeQueries({ queryKey: queryKeys.dive(id) });
      client.removeQueries({ queryKey: queryKeys.diveProfiles(id) });
      await invalidateData(client);
    },
  });
}

/**
 * Merges neighbouring dives into one, with a new id. A screen may still be open on
 * a source dive, so where it went is recorded before anything re-reads, and only
 * entries no screen is watching are removed: re-reading a watched one is what
 * tells that screen to move on (see src/lib/merged-dives.ts).
 */
export function useMergeDives(): UseMutationResult<MergeResult, Error, number[]> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (ids: number[]) => {
      const result = changed(mergeDives(ids));
      recordRemovedDives(ids);
      return result;
    },
    onSuccess: async (result, ids) => {
      recordMerge(ids, result.id);
      for (const id of ids) {
        client.removeQueries({ queryKey: queryKeys.dive(id), type: 'inactive' });
        client.removeQueries({ queryKey: queryKeys.diveProfiles(id), type: 'inactive' });
      }
      await invalidateData(client);
    },
  });
}

/**
 * Moves one of a dive's computers to the front. The dive keeps its id, so a re-read
 * is all the screens need: the dive, its profiles (keyed by computer index, which
 * all moved) and the list row, whose mode is the first computer's. The reordered
 * dive is put in the cache first, and `onApplied` runs before anything re-reads:
 * that is where a screen moves its selection, in step with the data.
 */
export function useMakeFirstDiveComputer(): UseMutationResult<
  Dive,
  Error,
  { id: number; dcIndex: number; onApplied?: () => Promise<void> }
> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, dcIndex }) => changed(makeFirstDiveComputer(id, dcIndex)),
    onSuccess: async (dive, { id, onApplied }) => {
      client.setQueryData(queryKeys.dive(id), dive);
      // Every index now names another computer: none of the cached plots is kept.
      client.removeQueries({ queryKey: queryKeys.diveProfiles(id), type: 'inactive' });
      await onApplied?.();
      await invalidateData(client);
    },
  });
}

export function useSaveSite(): UseMutationResult<number, Error, DiveSiteInput> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: DiveSiteInput) => changed(upsertDiveSite(input)),
    onSuccess: async () => {
      await invalidateData(client);
    },
  });
}

export function useDeleteSite(): UseMutationResult<void, Error, number> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (uuid: number) => changed(deleteDiveSite(uuid)),
    onSuccess: async () => {
      await invalidateData(client);
    },
  });
}

/** A new trip holding these dives; they leave any trip they were in. */
export function useCreateTrip(): UseMutationResult<
  Trip,
  Error,
  { diveIds: number[]; location?: string }
> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ diveIds, location }) => changed(createTrip(diveIds, location)),
    onSuccess: async () => {
      await invalidateData(client);
    },
  });
}

/** Moves dives into an existing trip. */
export function useAddDivesToTrip(): UseMutationResult<
  Trip,
  Error,
  { diveIds: number[]; tripId: number }
> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ diveIds, tripId }) => changed(addDivesToTrip(diveIds, tripId)),
    onSuccess: async () => {
      await invalidateData(client);
    },
  });
}

/** Takes dives out of their trips; a trip left without dives goes with them. */
export function useRemoveDivesFromTrip(): UseMutationResult<RemoveFromTripResult, Error, number[]> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (diveIds) => changed(removeDivesFromTrip(diveIds)),
    onSuccess: async () => {
      await invalidateData(client);
    },
  });
}

export function useUpdateTrip(): UseMutationResult<Trip, Error, { id: number; patch: TripPatch }> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }) => changed(updateTrip(id, patch)),
    onSuccess: async () => {
      await invalidateData(client);
    },
  });
}

/**
 * Takes every dive out of its trip. Not an edit the user would expect to lose,
 * so it does not wait for the debounce.
 */
export function useUngroupDives(): UseMutationResult<void, Error, void> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      changed(ungroupDives());
    },
    onSuccess: async () => {
      await invalidateData(client);
      await flush();
    },
  });
}

/**
 * Merges a file of any supported format into the loaded log and writes the
 * logbook straight away - an import is not a change the user would expect to
 * lose, so it does not wait for the mutation debounce.
 *
 * The merge renumbers dives, so this resets the derived subtree rather than
 * invalidating it.
 */
export function useImportFile(): UseMutationResult<ImportResult, Error, string> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (path: string) => {
      // The merge goes into whatever the module holds, so it must not start
      // before the working logbook is in there. A file handed over at launch
      // (share sheet, AirDrop, a tapped attachment) arrives while the initial
      // load may still be in flight, and that load would then land *after* the
      // merge: `loadFromXML` replaces the divelog, so the imported dives would
      // be gone from the list - and gone from disk too, because the persist
      // target is set by the same load and was still null when the import
      // asked for a save.
      await ensureLogbookLoaded(client);
      return changed(importFile(path));
    },
    onSuccess: async () => {
      await resetData(client);
      await flush();
    },
  });
}

/**
 * Adds a plan to the log as a planned dive. The module plans it again from these
 * arguments, so what is saved cannot be older than what is on screen. It waits for
 * the logbook for the reason an import does, and the dive numbers can move.
 */
export function useSavePlan(): UseMutationResult<SavePlanResult, Error, PlanInput> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: PlanInput) => {
      await ensureLogbookLoaded(client);
      return changed(savePlan(input));
    },
    onSuccess: async () => {
      await resetData(client);
      await flush();
    },
  });
}

/**
 * Merges the dives picked from a download into the loaded log, and writes it, for
 * the same reasons as an import above.
 */
export function useAcceptDownload(): UseMutationResult<ImportResult, Error, number[]> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (indices: number[]) => {
      // As an import: the merge must not land in a logbook still being loaded.
      await ensureLogbookLoaded(client);
      return changed(dcDownloadAccept(indices));
    },
    onSuccess: async () => {
      await resetData(client);
      await flush();
    },
  });
}

/**
 * Replaces the working logbook with `path`: the file is loaded and then saved
 * over the app's own logbook, so the picked file - which may be a temporary copy
 * handed over by another app - is never the file the app keeps writing to.
 */
export function useReplaceLogbook(): UseMutationResult<Logbook, Error, string> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (path: string): Promise<Logbook> => {
      // Same launch race as the import above, from the other side: a load still
      // in flight would resolve after this one and put the previous logbook
      // back, persist target included.
      return storageQueue(async () => {
        await settleLogbook(client);
        await flush();
        const target = ensureLogbook();
        const zip = isBackup(path) || /\.zip$/i.test(path);
        const source = new File('file://' + path.split('/').map(encodeURIComponent).join('/'));
        const files = zip ? source : snapshot(uuid.v4(), source.bytesSync());
        return withLogbookReplacement(t('errors.syncRunning'), async (install) => {
          let book: Logbook;
          await restore(files, install, async (lastLoad) => {
            book = { path: target, lastLoad };
            await adoptLogbook(client, book);
          }).catch((error) => {
            if (error instanceof InvalidBackupError) throw new Error(t('ui.invalidBackup'));
            throw error;
          });
          return book!;
        });
      });
    },
  });
}

/** Writes the current logbook to `path` for sharing. Flushes first. */
export function useExportTo(): UseMutationResult<void, Error, string> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (path: string) =>
      storageQueue(async () => {
        await ensureLogbookLoaded(client);
        // Anything still inside the debounce belongs in the export too.
        await flush();
        if (path.endsWith('.zip')) await exportBackup(new File('file://' + encodeURI(path)));
        else saveToXML(path);
      }),
  });
}

export type DiveCsvExport = { id: number; path: string; options: CsvExportOptions };

/**
 * Writes one dive to `path` as CSV for sharing. A read of the in-memory log, so
 * there is nothing to flush or invalidate.
 */
export function useExportDiveCSV(): UseMutationResult<void, Error, DiveCsvExport> {
  return useMutation({
    mutationFn: async ({ id, path, options }: DiveCsvExport) => {
      exportDiveCSV(id, path, options);
    },
  });
}

/**
 * Adds equipment to reviewed dives (see `assignReviewed`). Resolves only once
 * the file is written.
 */
export function useAssignGear(): UseMutationResult<
  Dive[],
  Error,
  { review: GearReview; ids: string[] }
> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ review, ids }) => {
      await ensureLogbookLoaded(client);
      return assignReviewed(review, ids);
    },
    onSettled: () => invalidateData(client),
  });
}

export function useBulkEdit(onSaveFailure: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (review: BulkReview) => {
      await ensureLogbookLoaded(client);
      return commitBulk(review, () => equipmentBook().revision);
    },
    onSuccess: (status) => {
      if (status === 'unsaved') onSaveFailure();
      return invalidateData(client);
    },
  });
}
