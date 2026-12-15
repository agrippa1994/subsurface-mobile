// AI-generated (Claude)
import type { QueryClient } from '@tanstack/react-query';

import { getHistoryState, getDive, linkDiveMedia, type DivePicture } from '../../modules/ssrf-core/src';
import { persistTarget, flush, schedulePersist } from './logbook-persist';
import { queryKeys } from './query-keys';

type Group = { id: number; add: DivePicture[] };
type LinkOutcome =
  | { kind: 'complete'; linked: number; warning?: unknown }
  | { kind: 'partial'; linked: number; error: unknown }
  | { kind: 'unverified'; error: unknown; verificationError: unknown };

function apply(groups: Group[], total: number): LinkOutcome {
  try {
    linkDiveMedia(groups);
    return { kind: 'complete', linked: total };
  } catch (error) {
    // Older clients write one group at a time. Never replay a batch after a late failure.
    try {
      let linked = 0;
      for (const { id, add } of groups) {
        const offsets = new Map((getDive(id).pictures ?? []).map(p => [p.filename, p.offsetSec]));
        linked += add.filter(p => offsets.get(p.filename) === p.offsetSec).length;
      }
      return linked === total
        ? { kind: 'complete', linked, warning: error }
        : { kind: 'partial', linked, error };
    } catch (verificationError) {
      return { kind: 'unverified', error, verificationError };
    }
  }
}

export async function savePhotoMatches(client: QueryClient, groups: Group[]) {
  const total = groups.reduce((sum, group) => sum + group.add.length, 0);
  const link = apply(groups, total);
  let write: { error: unknown; retry: () => Promise<boolean> } | undefined;
  let refresh: { error: unknown } | undefined;
  if (link.kind !== 'partial' || link.linked !== 0) {
    schedulePersist();
    const target = persistTarget();
    const revision = getHistoryState().revision;
    const loaded = client.getQueryState(queryKeys.log())?.dataUpdateCount;
    try {
      await flush();
    } catch (error) {
      write = {
        error,
        retry: async () => {
          if (
            target !== persistTarget() ||
            revision !== getHistoryState().revision ||
            loaded !== client.getQueryState(queryKeys.log())?.dataUpdateCount
          ) return false;
          await flush();
          return true;
        },
      };
    }
    try {
      await client.invalidateQueries({ queryKey: queryKeys.logData() }, { throwOnError: true });
    } catch (error) {
      refresh = { error };
    }
  }
  return { link, total, write, refresh };
}
