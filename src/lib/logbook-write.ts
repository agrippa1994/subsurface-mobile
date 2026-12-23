// AI-generated (Claude)
// Changing the logbook, whoever asks: a screen, the MCP server, an SSI upload.
//
// Every change goes the same way. The module applies it, the log is marked for saving in
// the same breath, the file is written now or by the debounce, and what the screens read
// out of the log is read again. Leaving out a step loses the change or shows an old one,
// so the steps are here and nowhere else.
//
// Free of React Native, so the Node tests reach it.

import type { QueryClient } from '@tanstack/react-query';

import { flush, logbookStamp, schedulePersist, unchangedSince } from '@/lib/logbook-persist';
import { queryKeys } from '@/lib/query-keys';

/**
 * A change that is in the log. Not saved, it stays there, and the next save writes it;
 * `retry` does so now. It answers false if the logbook has changed since, when there is
 * nothing left for this change to retry, and throws if the file still cannot be written.
 * Making the change again instead would apply it twice.
 */
export type Commit<T> =
  | { result: T; saved: true }
  | { result: T; saved: false; error: unknown; retry: () => Promise<boolean> };

/**
 * `reread`: dives keep their ids, so what is on screen stays until the new answer is in.
 * `reset`: ids may mean other dives now, or dives were renumbered. Every answer is dropped
 * first. Reset rather than removed: `removeQueries` only empties the cache, so a mounted
 * screen (the dive list sits in its tab the whole time) would keep what it last read.
 */
type Refresh = 'reread' | 'reset';

type CommitOptions<T> = {
  /** `soon`, by the debounce, unless whoever asked must not be ahead of the file. */
  save?: 'now' | 'soon';
  refresh?: Refresh | ((result: T) => Refresh);
  /** Runs once the change is made, before anything is read again. */
  applied?: (result: T) => void | Promise<void>;
  /** False for a call that turned out to change nothing. */
  changed?: (result: T) => boolean;
};

/** Re-reads all that comes out of the log. Never the load itself (see query-keys.ts). */
export function refreshLogbook(client: QueryClient, refresh: Refresh = 'reread'): Promise<void> {
  const filter = { queryKey: queryKeys.logData() };
  return refresh === 'reset' ? client.resetQueries(filter) : client.invalidateQueries(filter);
}

/** Makes a change. Rejects with the module's error if it refused, and then nothing changed. */
export async function commitLogbook<T>(
  client: QueryClient,
  apply: () => T | Promise<T>,
  { save = 'soon', refresh = 'reread', applied, changed }: CommitOptions<T> = {},
): Promise<Commit<T>> {
  const applying = apply();
  // Not awaited unless it has to be: between the change and the mark for saving it, nothing
  // else may run.
  const result = applying instanceof Promise ? await applying : applying;
  if (changed && !changed(result)) {
    return { result, saved: true };
  }
  schedulePersist();
  await applied?.(result);
  const commit: Commit<T> = save === 'now' ? await savedNow(result) : { result, saved: true };
  await refreshLogbook(client, typeof refresh === 'function' ? refresh(result) : refresh);
  return commit;
}

/** Writes what is pending, for a change made before. */
export async function savedNow<T>(result: T): Promise<Commit<T>> {
  const stamp = logbookStamp();
  try {
    await flush();
    return { result, saved: true };
  } catch (error) {
    const retry = async () => {
      if (!unchangedSince(stamp)) {
        return false;
      }
      await flush();
      return true;
    };
    return { result, saved: false, error, retry };
  }
}

/** The result, for a caller to whom "not saved" is a failure like any other. */
export function orThrow<T>(commit: Commit<T>): T {
  if (!commit.saved) {
    throw commit.error;
  }
  return commit.result;
}
