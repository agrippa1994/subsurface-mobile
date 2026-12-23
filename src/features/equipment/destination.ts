// AI-generated (Claude)
// The equipment screens are one route: which one it shows, and the way to each.

import type { Href } from 'expo-router';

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
