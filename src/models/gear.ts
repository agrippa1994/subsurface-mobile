// AI-generated (Claude)
// Equipment references on dives.
//
// A dive refers to an inventory item through an ordinary SSRF tag,
// `gear:<uuid>`, so desktop Subsurface keeps the reference untouched. Every
// part of the app that reads or writes those tags goes through this module:
// one case-insensitive notion of "the same item", one canonical spelling
// (lower case), and one policy for adding, removing and replacing gear. Tags
// that are not gear references, and references to items this logbook does not
// know (an item from another phone, a deleted item), are always preserved.

import type { DiveSummary } from './index';
import type { Equipment } from '@/models/portable';

const GEAR_TAG = /^gear:([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i;

/** The item id a tag refers to, lower case, or null for an ordinary tag. */
export function gearId(tag: string): string | null {
  const match = GEAR_TAG.exec(tag.trim());
  return match ? match[1].toLowerCase() : null;
}

export function isGearTag(tag: string): boolean {
  return gearId(tag) !== null;
}

export function gearTag(id: string): string {
  return 'gear:' + id.toLowerCase();
}

/** Ordinary tags in order, and the distinct item ids in first-seen order. */
export function splitTags(tags: readonly string[]): { ordinary: string[]; gear: string[] } {
  const ordinary: string[] = [];
  const gear: string[] = [];
  for (const tag of tags) {
    const id = gearId(tag);
    if (id === null) ordinary.push(tag);
    else if (!gear.includes(id)) gear.push(id);
  }
  return { ordinary, gear };
}

/** The ids `tags` refers to, deduplicated. */
export function gearIds(tags: readonly string[]): string[] {
  return splitTags(tags).gear;
}

/** Ordinary tags followed by the canonical spelling of each gear id. */
export function joinTags(ordinary: readonly string[], gear: readonly string[]): string[] {
  return [...ordinary.filter((tag) => !isGearTag(tag)), ...unique(gear).map(gearTag)];
}

function unique(ids: readonly string[]): string[] {
  return [...new Set(ids.map((id) => id.toLowerCase()))];
}

export type AssignMode = 'add' | 'remove' | 'replace';

/**
 * The gear ids a dive ends up with.
 * - add: `ids` are appended when missing.
 * - remove: `ids` are dropped.
 * - replace: every *known* id is dropped, then `ids` are added. Unknown ids
 *   stay, since nothing here can tell whether they are still worn.
 */
export function assignGear(
  current: readonly string[],
  ids: readonly string[],
  mode: AssignMode,
  known: ReadonlySet<string> = new Set(),
): string[] {
  const wanted = unique(ids);
  const kept = unique(current).filter((id) =>
    mode === 'remove' ? !wanted.includes(id) : mode === 'replace' ? !known.has(id) : true,
  );
  return mode === 'remove' ? kept : unique([...kept, ...wanted]);
}

/**
 * `tags` with its gear changed by `assignGear`, or null when nothing changes.
 * Tags that stay keep their position and spelling, so an unchanged dive is
 * never rewritten; a duplicate reference to one item collapses to its first.
 */
export function retag(
  tags: readonly string[],
  ids: readonly string[],
  mode: AssignMode,
  known?: ReadonlySet<string>,
): string[] | null {
  const target = assignGear(gearIds(tags), ids, mode, known);
  return withGear(tags, target);
}

/** `tags` carrying exactly the gear ids `target`; null when already so. */
export function withGear(tags: readonly string[], target: readonly string[]): string[] | null {
  const wanted = new Set(unique(target));
  const seen = new Set<string>();
  const next: string[] = [];
  for (const tag of tags) {
    const id = gearId(tag);
    if (id === null) next.push(tag);
    else if (wanted.has(id) && !seen.has(id)) {
      seen.add(id);
      next.push(tag);
    }
  }
  for (const id of wanted) if (!seen.has(id)) next.push(gearTag(id));
  return sameList(next, tags) ? null : next;
}

/** Copies a configuration's items onto `tags`, as individual references. */
export function applyConfiguration(
  tags: readonly string[],
  config: { itemIds: readonly string[] },
): string[] {
  return retag(tags, config.itemIds, 'add') ?? [...tags];
}

function sameList(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/** Which dives use each item, newest first. Built once per dive list. */
export type GearIndex = ReadonlyMap<string, readonly DiveSummary[]>;

export function indexGear(dives: readonly DiveSummary[]): GearIndex {
  const index = new Map<string, DiveSummary[]>();
  for (const dive of dives) {
    if (dive.planned || dive.invalid) continue;
    for (const id of gearIds(dive.tags)) {
      const list = index.get(id);
      if (list) list.push(dive);
      else index.set(id, [dive]);
    }
  }
  for (const list of index.values()) list.sort((a, b) => b.when - a.when);
  return index;
}

export const DEFAULT_FIELDS = ['suit', 'weight', 'cylinder'] as const;
export type DefaultField = (typeof DEFAULT_FIELDS)[number];

/**
 * The dive defaults a selection of items implies. A field is settled only when
 * every selected item that sets it agrees; competing values are reported so
 * the diver chooses instead of iteration order choosing for them.
 */
export function resolveDefaults(items: readonly Equipment[]): {
  values: Partial<Record<DefaultField, string>>;
  conflicts: DefaultField[];
} {
  const values: Partial<Record<DefaultField, string>> = {};
  const conflicts: DefaultField[] = [];
  for (const field of DEFAULT_FIELDS) {
    const found = [...new Set(items.map((i) => i[field]?.trim()).filter(Boolean) as string[])];
    if (found.length === 1) values[field] = found[0];
    else if (found.length > 1) conflicts.push(field);
  }
  return { values, conflicts };
}

/** The tag patches that bring each dive's gear in line; unchanged dives are left out. */
export function planAssignment(
  dives: readonly { id: number; tags: readonly string[] }[],
  ids: readonly string[],
  mode: AssignMode,
  known?: ReadonlySet<string>,
): { id: number; patch: { tags: string[] } }[] {
  return dives.flatMap((dive) => {
    const tags = retag(dive.tags, ids, mode, known);
    return tags ? [{ id: dive.id, patch: { tags } }] : [];
  });
}
