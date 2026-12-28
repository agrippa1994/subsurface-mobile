// AI-generated (Claude)
// Changing the logbook, whoever asks: a screen, the MCP server, an SSI upload.
//
// Every change goes the same way. It waits for the logbook to be loaded, the module applies
// it, the log is marked as changed in the same breath, the file is written, and what the
// screens read out of the log is read again. Leaving out a step loses the change or shows an
// old one, so the steps are here and nowhere else.
//
// The wait is the first of them because the module holds a single divelog: a change made
// while the first load is still in flight is overwritten when that load lands, and is not in
// the file either, since the same load says where the file is. A file handed over at launch
// (share sheet, AirDrop, a tapped attachment) arrives just then.
//
// So whatever a change has to be held against, such as a review the logbook must not have
// moved on from, is checked inside `apply`: nothing runs between the check and the change.
//
// A file that could not be written does not make the change fail: it is in the log, and
// making it again would apply it twice. The root of the app says so and tries again (see
// logbook-persist.ts). Whoever must not go on without the file calls `flush()` afterwards.

import type { QueryClient } from '@tanstack/react-query';

import { ensureLogbookLoaded } from '@/lib/logbook-load';
import { flush, markChanged } from '@/lib/logbook-persist';
import { queryKeys } from '@/lib/query-keys';

/**
 * `reread`: dives keep their ids, so what is on screen stays until the new answer is in.
 * `reset`: ids may mean other dives now, or dives were renumbered. Every answer is dropped
 * first. Reset rather than removed: `removeQueries` only empties the cache, so a mounted
 * screen (the dive list sits in its tab the whole time) would keep what it last read.
 */
type Refresh = 'reread' | 'reset';

export type CommitOptions<T> = {
  refresh?: Refresh | ((result: T) => Refresh);
  /** Runs once the change is made, before it is written and anything is read again. */
  applied?: (result: T) => void | Promise<void>;
  /** False for a call that turned out to change nothing. */
  changed?: (result: T) => boolean;
};

/** Re-reads all that comes out of the log. Never the load itself (see query-keys.ts). */
export function refreshLogbook(client: QueryClient, refresh: Refresh = 'reread'): Promise<void> {
  const filter = { queryKey: queryKeys.logData() };
  return refresh === 'reset' ? client.resetQueries(filter) : client.invalidateQueries(filter);
}

/**
 * Makes a change. Rejects with what `apply` threw, a check of its own or the module's
 * refusal, and then nothing changed.
 */
export async function commitLogbook<T>(
  client: QueryClient,
  apply: () => T | Promise<T>,
  { refresh = 'reread', applied, changed }: CommitOptions<T> = {},
): Promise<T> {
  await ensureLogbookLoaded(client);
  const applying = apply();
  // Not awaited unless it has to be: between the change and the mark for saving it, nothing
  // else may run.
  const result = applying instanceof Promise ? await applying : applying;
  if (changed && !changed(result)) {
    return result;
  }
  markChanged();
  await applied?.(result);
  // Reported by logbook-persist, see above.
  await flush().catch(() => undefined);
  await refreshLogbook(client, typeof refresh === 'function' ? refresh(result) : refresh);
  return result;
}
