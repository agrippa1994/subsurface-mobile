// AI-generated (Claude)
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { getHistoryState, localPhotoLinks, promotePhotoLinks } from '../../modules/ssrf-core/src';
import { recordProblem } from '@/lib/diagnostics';
import { photos } from '@/lib/dive-photos';
import { persistTarget, schedulePersist } from '@/lib/logbook-persist';
import { queryKeys } from '@/lib/query-keys';
import { photoPromotions } from '@/models/dive-photos';
import type { Logbook } from '@/lib/logbook-load';

export function usePhotoPromotion(loadedAt: number | null) {
  const client = useQueryClient();
  useEffect(() => {
    if (!photos || loadedAt === null) return;
    const library = photos;
    const log = client.getQueryState<Logbook>(queryKeys.log());
    if (!log?.data || log.dataUpdatedAt !== loadedAt) return;
    const path = log.data.path;
    let generation = 0;

    async function retry(token: number) {
      // A load can replace the divelog at the same path. Also avoid creating
      // an automatic history entry that would discard a pending redo.
      function current() {
        const state = client.getQueryState<Logbook>(queryKeys.log());
        return (
          generation === token &&
          state?.status === 'success' &&
          state.dataUpdateCount === log?.dataUpdateCount &&
          persistTarget() === path &&
          getHistoryState().redoDepth === 0
        );
      }
      if (!current()) return;
      const links = await photoPromotions(localPhotoLinks(), library, current);
      if (!Object.keys(links).length || !current() || !promotePhotoLinks(links)) return;
      schedulePersist();
      await client.invalidateQueries({ queryKey: queryKeys.logData() });
    }

    function onState(state: string | null) {
      generation++;
      if (state === 'active' || state === null) {
        // PhotoKit may be temporarily unavailable. The XML stays authoritative
        // and unresolved references will be tried again next time.
        void retry(generation).catch((error: unknown) => recordProblem('photo promotion', error));
      }
    }
    const sub = AppState.addEventListener('change', onState);
    onState(AppState.currentState ?? null);
    return () => {
      generation++;
      sub.remove();
    };
  }, [client, loadedAt]);
}
