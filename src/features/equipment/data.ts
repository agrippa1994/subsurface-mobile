// AI-generated (Claude)
// The equipment screens' shared reads and navigation.

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { Href } from 'expo-router';

import { equipmentBook } from '@/lib/logbook-file';
import { queryKeys } from '@/lib/query-keys';
import type { DiveSummary } from '@/models';
import { indexGear } from '@/models/gear';
import { useLogLoaded } from '@/queries/logbook';

/** Under the log's data key, so every logbook mutation and reload refreshes it. */
export const gearKey = [...queryKeys.logData(), 'equipment'] as const;

export function useGear(enabled = true) {
  return useQuery({ queryKey: gearKey, queryFn: equipmentBook, enabled: useLogLoaded() && enabled });
}

export function useGearIndex(dives: readonly DiveSummary[] | undefined) {
  return useMemo(() => indexGear(dives ?? []), [dives]);
}

/** Every equipment screen, one route. */
export type Destination =
  | { kind: 'inventory' }
  | { kind: 'detail'; id: string }
  | { kind: 'create' }
  | { kind: 'edit'; id: string }
  | { kind: 'service'; id: string }
  | { kind: 'configuration'; id?: string }
  | { kind: 'bulk' }
  | { kind: 'invalid' };

const MODES = {
  item: 'detail',
  new: 'create',
  edit: 'edit',
  service: 'service',
  config: 'configuration',
  bulk: 'bulk',
} as const;

export function parseDestination(params: { mode?: string; id?: string }): Destination {
  const { mode, id } = params;
  if (!mode) return { kind: 'inventory' };
  const kind = MODES[mode as keyof typeof MODES];
  switch (kind) {
    case 'create':
    case 'bulk':
      return { kind };
    case 'configuration':
      return { kind, id };
    case 'detail':
    case 'edit':
    case 'service':
      return id ? { kind, id } : { kind: 'invalid' };
    default:
      return { kind: 'invalid' };
  }
}

export function equipmentHref(destination: Exclude<Destination, { kind: 'invalid' }>): Href {
  const pathname = './equipment';
  if (destination.kind === 'inventory') return pathname;
  const mode = (Object.keys(MODES) as (keyof typeof MODES)[]).find(
    (key) => MODES[key] === destination.kind,
  )!;
  const id = 'id' in destination ? destination.id : undefined;
  return { pathname, params: { mode, ...(id ? { id } : {}) } };
}
