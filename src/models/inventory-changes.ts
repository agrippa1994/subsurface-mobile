// AI-generated (Claude)
// Whether an equipment form still says what it was opened with.

import { attributes, type Configuration, type Equipment } from './inventory';

/** Everything a form can change. A field that was filled in and cleared again is as good as none. */
function contents(item: Equipment) {
  return JSON.stringify([
    item.name,
    item.status ?? 'owned',
    attributes.map((key) => item[key] ?? ''),
    item.services ?? [],
    item.files ?? [],
  ]);
}

export function sameItem(a: Equipment, b: Equipment): boolean {
  return contents(a) === contents(b);
}

/** The order in which the items were ticked says nothing. */
export function sameConfiguration(a: Configuration, b: Configuration): boolean {
  return (
    a.name === b.name &&
    a.itemIds.length === b.itemIds.length &&
    a.itemIds.every((id) => b.itemIds.includes(id))
  );
}
