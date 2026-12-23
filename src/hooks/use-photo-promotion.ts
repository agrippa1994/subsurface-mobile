// AI-generated (Claude)
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { recordProblem } from '@/lib/diagnostics';
import { photos } from '@/lib/dive-photos';
import { logbookStamp, sameLogbook } from '@/lib/logbook-persist';
import { promotePhotos } from '@/lib/photo-linking';
import { queryKeys } from '@/lib/query-keys';
import type { Logbook } from '@/lib/logbook-load';

export function usePhotoPromotion(loadedAt: number | null) {
  const client = useQueryClient();
  useEffect(() => {
    if (!photos || loadedAt === null) return;
    const library = photos;
    if (client.getQueryState<Logbook>(queryKeys.log())?.dataUpdatedAt !== loadedAt) return;
    const stamp = logbookStamp();
    let generation = 0;

    function onState(state: string | null) {
      generation++;
      if (state === 'active' || state === null) {
        // PhotoKit may be temporarily unavailable. The XML stays authoritative
        // and unresolved references will be tried again next time.
        // A load can replace the divelog at the same path.
        const token = generation;
        void promotePhotos(client, library, () => generation === token && sameLogbook(stamp)).catch(
          (error: unknown) => recordProblem('photo promotion', error),
        );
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
