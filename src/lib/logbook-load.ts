// AI-generated (Claude)
// Loading the working logbook into the module, once, and waiting for it.
//
// A query, since the screens render its state, but not only theirs: every change to the
// log, a git sync and the MCP server have to wait for the same load.

import { queryOptions, type QueryClient } from '@tanstack/react-query';

import { background } from '../../modules/ssrf-core/src';
import type { LoadResult } from '@/models';
import { discardReplacedBooks, ensureLogbook } from '@/lib/logbook-file';
import { flush, persistTarget, setPersistTarget } from '@/lib/logbook-persist';
import { queryKeys } from '@/lib/query-keys';

export type Logbook = {
  /** Path of the logbook currently loaded. */
  path: string;
  /** Counts of the last load, for the "just imported" style summaries. */
  lastLoad: LoadResult;
};

/** Past the launch, when nobody is likely to be waiting for the core. */
const PRIME_AFTER_MS = 3000;
let priming: ReturnType<typeof setTimeout> | undefined;

/**
 * Has the undo history take in a log just loaded, before the first change has to wait for
 * it. If it does not come to it, that change does it, so a failure is nobody's concern.
 */
export function primeHistorySoon(): void {
  clearTimeout(priming);
  priming = setTimeout(() => {
    void (async () => background.primeHistory())().catch(() => undefined);
  }, PRIME_AFTER_MS);
}

/**
 * The working logbook: created empty on first run, then parsed into the module.
 *
 * A failed load leaves the module's divelog cleared, so the derived queries
 * below stay disabled rather than showing dives that are no longer there.
 *
 * Shared with the mutations rather than inlined into the hook: this load
 * replaces the module's divelog and sets the persist target, so anything that
 * changes the log has to be able to wait for it (see
 * src/queries/logbook-mutations.ts).
 */
export function logbookQuery() {
  return queryOptions({
    queryKey: queryKeys.log(),
    queryFn: async (): Promise<Logbook> => {
      const path = ensureLogbook();
      // A development refresh can drop this cache while the native log, and
      // a change to it not yet on disk, carry on. Save that change before the
      // reload reads the file back.
      if (persistTarget() === path) await flush();
      const lastLoad = await background.loadFromXML(path);
      setPersistTarget(path);
      discardReplacedBooks();
      primeHistorySoon();
      return { path, lastLoad };
    },
  });
}

/**
 * Resolves once the working logbook is in the module, loading it if the app has
 * not got round to it yet. Rejects with whatever the load failed on.
 */
export function ensureLogbookLoaded(client: QueryClient): Promise<Logbook> {
  return client.ensureQueryData(logbookQuery());
}

/**
 * Waits for the load above to finish, successfully or not. Used by the
 * mutations that replace the logbook wholesale: they do not need the loaded
 * content, but they must not be overtaken by a load that is still in flight.
 */
export async function settleLogbook(client: QueryClient): Promise<void> {
  await ensureLogbookLoaded(client).catch(() => undefined);
}
