// AI-generated (Claude)
// What the diver owns: an item of equipment, and a named set of items.

export const attributes = [
  'category',
  'manufacturer',
  'model',
  'serial',
  'purchase',
  'price',
  'currency',
  'notes',
  'due',
  'interval',
  'suit',
  'weight',
  'cylinder',
] as const;
export const statuses = ['owned', 'rented', 'borrowed', 'retired', 'sold', 'archived'] as const;
export type Attribute = (typeof attributes)[number];
export type Status = (typeof statuses)[number];
export type Service = { date: string; cost: string; notes: string };
/** What equipment and configurations share: a stable UUID and a display name. */
export type Identity = { id: string; name: string };
export type Equipment = Identity & {
  status?: Status;
  services?: Service[];
  files?: string[];
} & Partial<Record<Attribute, string>>;
/** A named set of items, copied onto dives as individual references. */
export type Configuration = Identity & { itemIds: string[] };

/** A day as it is stored, "2026-08-14". */
export function dateOk(s: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
  );
}
/** An amount as it is stored: a plain number, or empty. */
export function money(s: string) {
  return !s || (/^\d+(?:\.\d+)?$/.test(s) && Number.isFinite(Number(s)));
}
