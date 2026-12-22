import type { DiveSummary, BulkDivePatch, BulkRow } from './index';
import { formatNameList, parseNameList, parseTagInput } from './dive-edit';
import { isGearTag, splitTags } from './gear';

export type Draft = {
  buddy?: string;
  diveguide?: string;
  suit?: string;
  rating?: number;
  siteUuid?: number;
  add?: string;
  remove?: string;
  minutes?: string;
  first?: string;
  gear?: { revision: string; actions: Record<string, 'add' | 'remove'> };
};

export class BulkError extends Error {
  constructor(
    readonly code:
      | 'stale'
      | 'inventory'
      | 'first'
      | 'minutes'
      | 'date'
      | 'reserved'
      | 'collision'
      | 'conflict'
      | 'empty',
    readonly number?: number,
  ) {
    super(code);
  }
}

export function toggleGear(
  previous: Draft['gear'],
  revision: string,
  ids: readonly string[],
): Draft['gear'] {
  const actions = previous?.revision === revision ? { ...previous.actions } : {};
  const action = ids.every((id) => actions[id] === 'add')
    ? 'remove'
    : ids.every((id) => actions[id] === 'remove')
      ? undefined
      : 'add';
  for (const id of ids) {
    if (action) actions[id] = action;
    else delete actions[id];
  }
  return Object.keys(actions).length ? { revision, actions } : undefined;
}

export function checkInventory(expected?: string, actual?: string) {
  if (expected !== undefined && expected !== actual) throw new BulkError('inventory');
}

function integer(field: 'first' | 'minutes', value: string, min: number, max: number) {
  const n = Number(value);
  if (!/^[+-]?\d+$/.test(value.trim()) || !Number.isSafeInteger(n) || n < min || n > max)
    throw new BulkError(field);
  return n;
}

const fold = (value: string) => value.toLocaleLowerCase();
export function availableTags(tags: readonly string[], draft: Draft) {
  const used = new Set(parseTagInput([draft.add, draft.remove].join(',')).map(fold));
  return tags.filter((tag) => !used.has(fold(tag)));
}

function tagChanges(draft: Draft) {
  const add = parseTagInput(draft.add ?? '');
  const remove = parseTagInput(draft.remove ?? '');
  if ([...add, ...remove].some(isGearTag)) throw new BulkError('reserved');
  const removed = new Set(remove.map(fold));
  if (add.some((tag) => removed.has(fold(tag)))) throw new BulkError('conflict');
  const actions = Object.entries(draft.gear?.actions ?? {});
  return (tags: string[], patch: BulkDivePatch) => {
    if (!actions.length && !add.length && !remove.length) return;
    const { ordinary, gear } = splitTags(tags);
    const existing = new Set(ordinary.map(fold));
    const addTags = add.filter((tag) => !existing.has(fold(tag)));
    const removeTags = ordinary.filter((tag) => removed.has(fold(tag)));
    if (addTags.length) patch.addTags = addTags;
    if (removeTags.length) patch.removeTags = removeTags;
    for (const [id, mode] of actions) {
      if (mode === 'add' && !gear.includes(id)) (patch.addGear ??= []).push(id);
      if (mode === 'remove' && gear.includes(id)) (patch.removeGear ??= []).push(id);
    }
  };
}

export function filteredIds(matches: readonly DiveSummary[]) {
  return new Set(matches.map((d) => d.id));
}

export function planBulk(
  all: readonly DiveSummary[],
  selected: readonly DiveSummary[],
  draft: Draft,
): BulkRow[] {
  const ids = new Set(selected.map((d) => d.id));
  if (
    !ids.size ||
    ids.size !== selected.length ||
    all.filter((d) => ids.has(d.id)).length !== ids.size
  )
    throw new BulkError('stale');
  const taken = new Set(all.filter((d) => !ids.has(d.id)).map((d) => d.number));
  const first = draft.first
    ? integer('first', draft.first, 1, 2147483648 - selected.length)
    : undefined;
  const offset = draft.minutes ? integer('minutes', draft.minutes, -31557600, 31557600) * 60 : 0;
  const applyTags = tagChanges(draft);
  // The shared autocomplete leaves a comma ready for the next person.
  const people: Pick<Draft, 'buddy' | 'diveguide'> = {};
  for (const key of ['buddy', 'diveguide'] as const) {
    const raw = draft[key];
    if (raw === undefined) continue;
    const value = formatNameList(parseNameList(raw));
    if (value || raw === '') people[key] = value;
  }

  return [...selected]
    .sort((a, b) => a.when - b.when || a.id - b.id)
    .map((before, i) => {
      const patch: BulkDivePatch = {};
      for (const key of ['buddy', 'diveguide', 'suit'] as const) {
        const value = key === 'suit' ? draft.suit?.trim() : people[key];
        if (value !== undefined && value !== before[key]) patch[key] = value;
      }
      for (const key of ['rating', 'siteUuid'] as const) {
        if (draft[key] !== undefined && draft[key] !== before[key]) patch[key] = draft[key];
      }
      if (first !== undefined) {
        if (taken.has(first + i)) throw new BulkError('collision', first + i);
        if (first + i !== before.number) patch.number = first + i;
      }
      if (offset) {
        patch.when = before.when + offset;
        if (patch.when < 1 || patch.when >= 1893456000) throw new BulkError('date');
      }
      applyTags(before.tags, patch);
      return { id: before.id, before, patch };
    });
}
