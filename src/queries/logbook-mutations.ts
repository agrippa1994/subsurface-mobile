// AI-generated (Claude)
// Changing the logbook.
//
// Every mutation goes through commitLogbook (src/lib/logbook-write.ts), which applies the
// change, saves it and has everything read again. What is said here is which change it is
// and whether dive ids survive.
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
  background,
  addDivesToTrip,
  createTrip,
  deleteDive,
  deleteDiveSite,
  exportDiveCSV,
  withLogbookReplacement,
  makeFirstDiveComputer,
  mergeDives,
  removeDivesFromTrip,
  addDive,
  addSharedDive,
  exportSharedDive,
  readSharedDive,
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
  SharedDive,
  RemoveFromTripResult,
  Trip,
  TripPatch,
  UngroupResult,
} from '@/models';
import { File } from 'expo-file-system';
import { uuid } from 'expo';
import { fromNativePath } from '@/lib/native-path';
import { snapshot } from '@/models/book-format';
import { t } from '@/i18n';
import {
  ensureLogbook,
  isBackup,
  exportBackup,
  InvalidBackupError,
  storageQueue,
  restore,
} from '@/lib/logbook-file';
import { equipmentBook } from '@/lib/equipment-book';
import { commitBulk } from '@/lib/bulk-write';
import { linkPhotos } from '@/lib/photo-linking';
import type { PhotoGroup } from '@/models/photo-matches';
import type { BulkReview } from '@/models/bulk-review';
import { assignReviewed, type GearReview } from '@/lib/dive-changes';
import { flush, recordRemovedDives, setPersistTarget } from '@/lib/logbook-persist';
import { commitLogbook, refreshLogbook } from '@/lib/logbook-write';
import { recordMerge } from '@/lib/merged-dives';
import { queryKeys } from '@/lib/query-keys';
import { ensureLogbookLoaded, primeHistorySoon, settleLogbook, type Logbook } from '@/lib/logbook-load';

/**
 * After a load: point the cache at the new logbook and reset everything read
 * out of the old one. The root key is set rather than invalidated so that
 * nothing re-runs `loadFromXML` behind this.
 */
export async function adoptLogbook(client: QueryClient, logbook: Logbook): Promise<void> {
  setPersistTarget(logbook.path);
  client.setQueryData(queryKeys.log(), logbook);
  primeHistorySoon();
  await refreshLogbook(client, 'reset');
}

/** A change to the loaded log. It is in the file when the mutation is done. */
function useEdit<Variables, Result>(
  apply: (variables: Variables) => Result,
  applied?: (result: Result, variables: Variables, client: QueryClient) => void | Promise<void>,
): UseMutationResult<Result, Error, Variables> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (variables: Variables) => {
      await ensureLogbookLoaded(client);
      return commitLogbook(client, () => apply(variables), {
        applied: (result) => applied?.(result, variables, client),
      });
    },
  });
}

/**
 * Brings dives in from outside the log.
 *
 * It goes into whatever the module holds, so it must not start before the working
 * logbook is in there. A file handed over at launch (share sheet, AirDrop, a tapped
 * attachment) arrives while the initial load may still be in flight, and that load
 * would then land *after* the merge: `loadFromXML` replaces the divelog, so the
 * imported dives would be gone from the list - and gone from disk too, because the
 * persist target is set by the same load and was still null when the import asked
 * for a save.
 *
 * Dives can be renumbered, so this resets what was read rather than re-reading it.
 */
function useMergeIn<Variables, Result>(
  apply: (variables: Variables) => Result | Promise<Result>,
): UseMutationResult<Result, Error, Variables> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (variables: Variables) => {
      await ensureLogbookLoaded(client);
      return commitLogbook(client, () => apply(variables), { refresh: 'reset' });
    },
  });
}

export function useUpdateDive(): UseMutationResult<Dive, Error, { id: number; patch: DivePatch }> {
  return useEdit(({ id, patch }) => updateDive(id, patch));
}

/** Adds a dive by hand. */
export function useAddDive(): UseMutationResult<Dive, Error, NewDiveInput> {
  return useEdit(addDive);
}

/** Adds the dive another diver shared, as the form left it. */
export function useAddSharedDive(): UseMutationResult<
  Dive,
  Error,
  { path: string; patch: DivePatch }
> {
  return useEdit(({ path, patch }) => addSharedDive(path, patch));
}

/**
 * Removes a dive. The dive's own cache entries are *removed* rather than
 * invalidated: nothing can answer for that id any more, so a refetch behind the
 * closing screen would only come back as "no dive with id".
 */
export function useDeleteDive(): UseMutationResult<DeleteDiveResult, Error, number> {
  return useEdit(deleteDive, (_result, id, client) => {
    recordRemovedDives([id]);
    client.removeQueries({ queryKey: queryKeys.dive(id) });
    client.removeQueries({ queryKey: queryKeys.diveProfiles(id) });
  });
}

/**
 * Merges neighbouring dives into one, with a new id. A screen may still be open on
 * a source dive, so where it went is recorded before anything re-reads, and only
 * entries no screen is watching are removed: re-reading a watched one is what
 * tells that screen to move on (see src/lib/merged-dives.ts).
 */
export function useMergeDives(): UseMutationResult<MergeResult, Error, number[]> {
  return useEdit(mergeDives, (result, ids, client) => {
    recordRemovedDives(ids);
    recordMerge(ids, result.id);
    for (const id of ids) {
      client.removeQueries({ queryKey: queryKeys.dive(id), type: 'inactive' });
      client.removeQueries({ queryKey: queryKeys.diveProfiles(id), type: 'inactive' });
    }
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
  return useEdit(
    ({ id, dcIndex }) => makeFirstDiveComputer(id, dcIndex),
    async (dive, { id, onApplied }, client) => {
      client.setQueryData(queryKeys.dive(id), dive);
      // Every index now names another computer: none of the cached plots is kept.
      client.removeQueries({ queryKey: queryKeys.diveProfiles(id), type: 'inactive' });
      await onApplied?.();
    },
  );
}

export function useSaveSite(): UseMutationResult<number, Error, DiveSiteInput> {
  return useEdit(upsertDiveSite);
}

export function useDeleteSite(): UseMutationResult<void, Error, number> {
  return useEdit(deleteDiveSite);
}

/** A new trip holding these dives; they leave any trip they were in. */
export function useCreateTrip(): UseMutationResult<
  Trip,
  Error,
  { diveIds: number[]; location?: string }
> {
  return useEdit(({ diveIds, location }) => createTrip(diveIds, location));
}

/** Moves dives into an existing trip. */
export function useAddDivesToTrip(): UseMutationResult<
  Trip,
  Error,
  { diveIds: number[]; tripId: number }
> {
  return useEdit(({ diveIds, tripId }) => addDivesToTrip(diveIds, tripId));
}

/** Takes dives out of their trips; a trip left without dives goes with them. */
export function useRemoveDivesFromTrip(): UseMutationResult<RemoveFromTripResult, Error, number[]> {
  return useEdit(removeDivesFromTrip);
}

export function useUpdateTrip(): UseMutationResult<Trip, Error, { id: number; patch: TripPatch }> {
  return useEdit(({ id, patch }) => updateTrip(id, patch));
}

/** Takes every dive out of its trip. */
export function useUngroupDives(): UseMutationResult<UngroupResult, Error, void> {
  return useEdit(() => ungroupDives());
}

/** Merges a file of any supported format into the loaded log. */
export function useImportFile(): UseMutationResult<ImportResult, Error, string> {
  return useMergeIn((path: string) => background.importFile(path));
}

/**
 * Adds a plan to the log as a planned dive. The module plans it again from these
 * arguments, so what is saved cannot be older than what is on screen.
 */
export function useSavePlan(): UseMutationResult<SavePlanResult, Error, PlanInput> {
  return useMergeIn(savePlan);
}

/** Merges the dives picked from a download into the loaded log. */
export function useAcceptDownload(): UseMutationResult<ImportResult, Error, number[]> {
  return useMergeIn(background.dcDownloadAccept);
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
        const source = new File(fromNativePath(path));
        const files = zip ? source : snapshot(uuid.v4(), source.bytesSync());
        return withLogbookReplacement(t('errors.syncRunning'), async (install) => {
          let book: Logbook;
          await restore(files, install, async (lastLoad) => {
            book = { path: target, lastLoad };
            await adoptLogbook(client, book);
          }).catch((error) => {
            if (error instanceof InvalidBackupError) throw new Error(t('errors.invalidBackup'));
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
        // A change that could not be written belongs in the export too.
        await flush();
        if (path.endsWith('.zip')) await exportBackup(new File(fromNativePath(path)));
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

/** Writes one dive to `path` for another diver. A read, as for CSV. */
export function useExportSharedDive(): UseMutationResult<void, Error, { id: number; path: string }> {
  return useMutation({
    mutationFn: async ({ id, path }) => {
      exportSharedDive(id, path);
    },
  });
}

/**
 * The dive in a file another diver shared, null for any other file. It is held against
 * the logbook, for its number, its site and the dives at the same time, so that
 * load comes first.
 */
export function useReadSharedDive(): UseMutationResult<SharedDive | null, Error, string> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (path) => {
      // Settled is enough: with a logbook that cannot be read, another can still be opened.
      await settleLogbook(client);
      return readSharedDive(path);
    },
  });
}

/** Adds equipment to reviewed dives (see `assignReviewed`). */
export function useAssignGear(): UseMutationResult<
  Dive[],
  Error,
  { review: GearReview; ids: string[] }
> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ review, ids }) => {
      await ensureLogbookLoaded(client);
      return assignReviewed(client, review, ids);
    },
  });
}

/** Applies a bulk edit as it was reviewed. */
export function useBulkEdit(): UseMutationResult<Dive[], Error, BulkReview> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (review: BulkReview) => {
      await ensureLogbookLoaded(client);
      return commitBulk(client, review, () => equipmentBook().revision);
    },
  });
}

/** Links the photos of a reviewed match. */
export function useLinkPhotos(): UseMutationResult<Dive[], Error, readonly PhotoGroup[]> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (groups: readonly PhotoGroup[]) => linkPhotos(client, groups),
  });
}
