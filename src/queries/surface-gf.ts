// AI-generated (Claude)
// The surface GF series out of the core, and the preferences that steer it.
//
// Under ['log', 'data'] like every other read of the logbook, so an edit, an
// import or a new dive recomputes it (a new latest dive changes everything).
import {
  keepPreviousData,
  skipToken,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';

import { surfaceGf } from '../../modules/ssrf-core/src';
import { queryKeys } from '@/lib/query-keys';
import type { GradientFactors, SurfaceGfSeries } from '@/models';
import type { SurfaceGfSettings } from '@/models/surface-gf-pressure';
import { useLogLoaded } from '@/queries/logbook';
import { useSettings, useUpdateSettings } from '@/queries/settings';

/** The series after a dive. Null asks the core for nothing. */
export function useSurfaceGfSeries(
  diveId: number | null,
  gf: GradientFactors,
  ambientMbar: number,
): UseQueryResult<SurfaceGfSeries> {
  return useQuery({
    queryKey: queryKeys.surfaceGf(diveId, gf, ambientMbar),
    queryFn: diveId === null ? skipToken : () => surfaceGf({ id: diveId, ...gf, ambientMbar }),
    enabled: useLogLoaded(),
    // A new barometer reading changes the key; keep drawing the last series
    // meanwhile rather than flashing the card away.
    placeholderData: keepPreviousData,
  });
}

export function useSurfaceGfSettings(): SurfaceGfSettings {
  return useSettings().surfaceGf;
}

export function useSetSurfaceGfSettings(): (patch: Partial<SurfaceGfSettings>) => void {
  const { mutate } = useUpdateSettings();
  return useCallback(
    (patch: Partial<SurfaceGfSettings>) =>
      mutate(({ surfaceGf }) => ({ surfaceGf: { ...surfaceGf, ...patch } })),
    [mutate],
  );
}
