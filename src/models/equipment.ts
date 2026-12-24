// AI-generated (Claude)
// What the recorded dives say about an item: how often and how long it was
// used, how many dives since its last service, and whether service is due.
// Derived, never stored, so it always agrees with the logbook.

import type { DiveSummary } from './index';
import type { Equipment } from '@/models/inventory';
import type { GearIndex } from './gear';
import { wallClockOf } from './wall-clock';

export const day = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0, 10);

// Device instants use local dates. Stored dives already encode wall time as UTC.
export function localDay(date = new Date()) {
  return day(wallClockOf(date.getTime()));
}

export type Usage = {
  /** Newest first. */
  linked: readonly DiveSummary[];
  since: number;
  seconds: number;
  costPerDive: number | null;
  due: boolean;
};

function costPerDive(item: Equipment, count: number): number | null {
  const services = item.services ?? [];
  if (!count || (!item.price && !services.some((service) => service.cost))) return null;
  const total = services.reduce((sum, service) => sum + Number(service.cost), Number(item.price || 0));
  return total / count;
}

export function equipmentCurrency(value = '') {
  const currency = value.trim();
  return /^[a-z]{3}$/i.test(currency) ? currency.toUpperCase() : currency;
}

export function diveEquipmentCosts(ids: readonly string[], items: readonly Equipment[], index: GearIndex) {
  const inventory = new Map(items.map((item) => [item.id.toLowerCase(), item]));
  const totals = new Map<string, number>();
  const rows = ids.map((id) => {
    const item = inventory.get(id);
    const cost = item ? costPerDive(item, index.get(id)?.length ?? 0) : null;
    const currency = equipmentCurrency(item?.currency);
    if (cost !== null) totals.set(currency, (totals.get(currency) ?? 0) + cost);
    return { id, item, cost, currency };
  });
  return { rows, totals };
}

export function usage(item: Equipment, index: GearIndex, today = localDay()): Usage {
  const linked = index.get(item.id.toLowerCase()) ?? [];
  const services = item.services ?? [];
  const last = services
    .map((s) => s.date)
    .sort()
    .at(-1);
  const since = last ? linked.filter((d) => day(d.when) > last).length : linked.length;
  return {
    linked,
    since,
    seconds: linked.reduce((n, d) => n + d.durationSec, 0),
    costPerDive: costPerDive(item, linked.length),
    due: !!((item.due && item.due <= today) || (item.interval && since >= Number(item.interval))),
  };
}

export const INACTIVE_STATUSES = ['retired', 'sold', 'archived'] as const;

export function isInactive(item: Equipment): boolean {
  return (INACTIVE_STATUSES as readonly string[]).includes(item.status ?? 'owned');
}
