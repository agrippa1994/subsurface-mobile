// AI-generated (Claude)
// What the recorded dives say about an item: how often and how long it was
// used, how many dives since its last service, and whether service is due.
// Derived, never stored, so it always agrees with the logbook.

import type { DiveSummary } from './index';
import type { Equipment } from '@/lib/portable';
import type { GearIndex } from './gear';

export const day = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);

// Device instants use local dates. Stored dives already encode wall time as UTC.
export function localDay(date = new Date()) {
  return day(date.getTime() / 1000 - date.getTimezoneOffset() * 60);
}

export type Usage = {
  /** Newest first. */
  linked: readonly DiveSummary[];
  since: number;
  seconds: number;
  costPerDive: number | null;
  due: boolean;
};

export function usage(item: Equipment, index: GearIndex, today = localDay()): Usage {
  const linked = index.get(item.id.toLowerCase()) ?? [];
  const services = item.services ?? [];
  const last = services
    .map((s) => s.date)
    .sort()
    .at(-1);
  const since = last ? linked.filter((d) => day(d.when) > last).length : linked.length;
  const cost = services.reduce((n, s) => n + Number(s.cost || 0), Number(item.price || 0));
  return {
    linked,
    since,
    seconds: linked.reduce((n, d) => n + d.durationSec, 0),
    costPerDive: linked.length && cost ? cost / linked.length : null,
    due: !!((item.due && item.due <= today) || (item.interval && since >= Number(item.interval))),
  };
}

export const INACTIVE_STATUSES = ['retired', 'sold', 'archived'] as const;

export function isInactive(item: Equipment): boolean {
  return (INACTIVE_STATUSES as readonly string[]).includes(item.status ?? 'owned');
}
