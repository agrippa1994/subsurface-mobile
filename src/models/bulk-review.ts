// AI-generated (Claude)
// What a bulk edit will do, dive by dive, for the diver to read before it is done.

import type { DiveSummary } from './index';
import type { LogbookStamp } from './logbook-stamp';
import {
  BulkError,
  checkInventory,
  planBulk,
  type BulkPatch,
  type BulkRow,
  type Draft,
} from './bulk-edit';

export type BulkField = keyof BulkPatch;
type Change = { field: BulkField; before: string; after: string };
export type ReviewItem = { id: number; title: string; changes: Change[] };
export type BulkReview = {
  /** Of the logbook as the review saw it. */
  stamp: LogbookStamp;
  inventory?: string;
  rows: readonly BulkRow[];
  items: readonly ReviewItem[];
};

export function distinctLabels<T extends number | string>(
  entries: readonly (readonly [T, string])[],
) {
  const counts = new Map<string, number>();
  for (const [, name] of entries) counts.set(name, (counts.get(name) ?? 0) + 1);
  return new Map(
    entries.map(([id, name]) => [
      id,
      !name ? String(id) : counts.get(name) === 1 ? name : name + ' (' + id + ')',
    ]),
  );
}

export function reviewBulk(
  all: readonly DiveSummary[],
  selected: readonly DiveSummary[],
  draft: Draft,
  stamp: LogbookStamp,
  sites: ReadonlyMap<number, string>,
  gear: ReadonlyMap<string, string>,
  date: (when: number) => string,
  inventory?: string,
): BulkReview {
  checkInventory(draft.gear?.revision, inventory);
  const rows = planBulk(all, selected, draft).filter((r) => Object.keys(r.patch).length);
  if (!rows.length) throw new BulkError('empty');
  const items = rows.map(({ id, before, patch }) => {
    const changes: Change[] = [];
    for (const field of ['buddy', 'diveguide', 'suit', 'number', 'rating'] as const) {
      const value = patch[field];
      if (value !== undefined)
        changes.push({ field, before: String(before[field] || '—'), after: String(value || '—') });
    }
    if (patch.siteUuid !== undefined) {
      if (patch.siteUuid && !sites.has(patch.siteUuid)) throw new BulkError('stale');
      changes.push({
        field: 'siteUuid',
        before: sites.get(before.siteUuid) || before.siteName || '—',
        after: sites.get(patch.siteUuid) || '—',
      });
    }
    if (patch.when !== undefined)
      changes.push({ field: 'when', before: date(before.when), after: date(patch.when) });
    for (const field of ['addTags', 'removeTags', 'addGear', 'removeGear'] as const) {
      const values = patch[field];
      if (!values) continue;
      const text =
        field === 'addTags' || field === 'removeTags'
          ? values.join(', ')
          : values
              .map((key) => {
                const name = gear.get(key);
                if (!name) throw new BulkError('inventory');
                return name;
              })
              .join(', ');
      const adding = field === 'addTags' || field === 'addGear';
      changes.push({ field, before: adding ? '—' : text, after: adding ? text : '—' });
    }
    return {
      id,
      title: ['#' + before.number, date(before.when), sites.get(before.siteUuid) || before.siteName]
        .filter(Boolean)
        .join(' · '),
      changes,
    };
  });
  return {
    stamp,
    rows,
    items,
    inventory: draft.gear?.revision,
  };
}
