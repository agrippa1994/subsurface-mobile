// AI-generated (Claude)
// Changing the logbook, whoever asks: a screen, the MCP server, an SSI upload.
//
// Every change goes the same way. The module applies it, the log is marked as changed in
// the same breath, the file is written, and what the screens read out of the log is read
// again. Leaving out a step loses the change or shows an old one, so the steps are here
// and nowhere else.
//
// A file that could not be written does not make the change fail: it is in the log, and
// making it again would apply it twice. The root of the app says so and tries again (see
// logbook-persist.ts). Whoever must not go on without the file calls `flush()` afterwards.
//
// Free of React Native, so the Node tests reach it.

import type { QueryClient } from '@tanstack/react-query';

import { flush, markChanged } from '@/lib/logbook-persist';
import { queryKeys } from '@/lib/query-keys';

/**
 * `reread`: dives keep their ids, so what is on screen stays until the new answer is in.
 * `reset`: ids may mean other dives now, or dives were renumbered. Every answer is dropped
 * first. Reset rather than removed: `removeQueries` only empties the cache, so a mounted
 * screen (the dive list sits in its tab the whole time) would keep what it last read.
 */
type Refresh = 'reread' | 'reset';

type CommitOptions<T> = {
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

/** Makes a change. Rejects with the module's error if it refused, and then nothing changed. */
export async function commitLogbook<T>(
  client: QueryClient,
  apply: () => T | Promise<T>,
  { refresh = 'reread', applied, changed }: CommitOptions<T> = {},
): Promise<T> {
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
