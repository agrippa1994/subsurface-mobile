// AI-generated (Claude)
// Public TypeScript API of the ssrf-core native module.
//
// The functions are api.ts's; this file is what carries their calls to the one native
// entry point (`call(method, argsJson)`) and back. The native module owns the in-memory
// divelog; all values are the core's raw integer units - see SsrfCore.types.ts.
import SsrfCoreModule from './SsrfCoreModule';
import { createCore, type AsyncCore, type Carrier } from './api';
import type { CoreMethod, CoreReplies } from './methods';
import { SsrfCoreError, type CoreEvent, type HistoryState, type LoadResult } from './SsrfCore.types';

export * from './SsrfCore.types';

type Envelope<T> = (
  { ok: true; result: T; errors?: string[] } | { ok: false; error: string; errors?: string[] }
) & { history?: HistoryState };

const historyListeners = new Set<(state: HistoryState) => void>();
let lastHistoryRevision = -1;

/**
 * Told whenever the undo history changes, whichever call changed it: the reply of any
 * method carries the new state if it did, so a new mutation needs nothing here.
 */
export function subscribeHistory(listener: (state: HistoryState) => void): () => void {
  historyListeners.add(listener);
  return () => {
    historyListeners.delete(listener);
  };
}

/** What a reply says, whichever way it came. */
function open<M extends CoreMethod>(json: string): CoreReplies[M] {
  const reply = JSON.parse(json) as Envelope<CoreReplies[M]>;
  // A reply from the background can be read after that of a later call on this thread.
  if (reply.history && reply.history.revision > lastHistoryRevision) {
    lastHistoryRevision = reply.history.revision;
    for (const listener of historyListeners) {
      listener(reply.history);
    }
  }
  if (!reply.ok) {
    throw new SsrfCoreError(reply.error, reply.errors ?? []);
  }
  return reply.result;
}

const call: Carrier = <M extends CoreMethod, T>(
  method: M,
  args: object = {},
  read?: (reply: CoreReplies[M]) => T,
) => {
  const reply = open<M>(SsrfCoreModule.call(method, JSON.stringify(args)));
  return read ? read(reply) : reply;
};

let queue: Promise<unknown> = Promise.resolve();

/** In the order asked for, though each runs on a thread of its own. */
function callInBackground<M extends CoreMethod>(method: M, args: object): Promise<CoreReplies[M]> {
  const reply = queue.then(async () =>
    open<M>(await SsrfCoreModule.callAsync(method, JSON.stringify(args))),
  );
  queue = reply.catch(() => undefined);
  return reply;
}

// Keep reads available for React Query's cache refresh, but reject competing
// writes synchronously. Queuing them would replay IDs from the previous log.
export class LogbookLockedError extends Error {}

let replacementError: string | undefined;

function assertUnlocked() {
  if (replacementError !== undefined) throw new LogbookLockedError(replacementError);
}

export async function withLogbookReplacement<T>(
  busyMessage: string,
  work: (install: (source: string, path: string) => Promise<LoadResult>) => Promise<T>,
): Promise<T> {
  assertUnlocked();
  replacementError = busyMessage;
  try {
    return await work((source, path) =>
      callInBackground('replaceLogbook', { source, path, preserveBytes: true }),
    );
  } finally {
    replacementError = undefined;
  }
}

const write: Carrier = <M extends CoreMethod, T>(
  method: M,
  args: object = {},
  read?: (reply: CoreReplies[M]) => T,
) => {
  assertUnlocked();
  return read ? call(method, args, read) : call(method, args);
};

export const {
  replaceLogbook,
  loadFromXML,
  saveToXML,
  exportDiveCSV,
  clear,
  importSuunto,
  importFile,
  configure,
  configurePreferences,
  defaultCylinder,
  listDives,
  linkDiveMedia,
  localPhotoLinks,
  promotePhotoLinks,
  getDive,
  getProfile,
  getStatistics,
  statsChart,
  nitroxPlan,
  surfaceGf,
  planDive,
  savePlan,
  gasInfo,
  plannerOptions,
  plannerSurface,
  listDiveSites,
  getLastError,
  upsertDiveSite,
  deleteDiveSite,
  updateDive,
  addDive,
  previewNewDive,
  undo,
  redo,
  getHistoryState,
  primeHistory,
  clearHistory,
  deleteDive,
  previewDive,
  ungroupDives,
  dcListComputers,
  dcDetect,
  configureDownloads,
  dcDownloadStart,
  dcDownloadStatus,
  dcDownloadCancel,
  dcDownloadAccept,
  dcDownloadDiscard,
  bleScanStart,
  bleScanStop,
  bleScanStatus,
  listTrips,
  createTrip,
  addDivesToTrip,
  removeDivesFromTrip,
  updateTrip,
  listMergePairs,
  previewMerge,
  mergeDives,
  makeFirstDiveComputer,
  updateDives,
  listSampleHashes,
  bulkEdit,
} = createCore(call, write);

// The carrier's type is that of an immediate answer; AsyncCore is what these return.
const later = (async (method: CoreMethod, args: object = {}, read?: (reply: never) => unknown) => {
  assertUnlocked();
  const reply = await callInBackground(method, args);
  return read ? read(reply as never) : reply;
}) as unknown as Carrier;

/**
 * What takes long enough on a large logbook to be felt: it parses files, or the whole log
 * again. The same functions, off the JS thread, so that the screen goes on moving.
 *
 * The core does one thing at a time. A call on this thread meanwhile waits for these to
 * finish, and the screen with it, so do not read the log until they have.
 */
export const background: Pick<
  AsyncCore,
  'loadFromXML' | 'importFile' | 'dcDownloadAccept' | 'undo' | 'redo' | 'primeHistory'
> = createCore(later) as unknown as AsyncCore;

/** Native pushes: download progress, scan results, the state of the adapter. */
export function addCoreEventListener(listener: (event: CoreEvent) => void): { remove(): void } {
  return SsrfCoreModule.addListener('onCoreEvent', ({ json }: { json: string }) => {
    listener(JSON.parse(json) as CoreEvent);
  });
}

/**
 * Android only: copies a `content://` file (what "Open with" hands the app)
 * into the cache under its display name and returns the plain path the core
 * can read. Throws on any other platform, where no such URL arrives.
 */
export function copyContentUri(uri: string): Promise<string> {
  if (!SsrfCoreModule.copyContentUri) {
    throw new Error('copyContentUri is only available on Android');
  }
  return SsrfCoreModule.copyContentUri(uri);
}
