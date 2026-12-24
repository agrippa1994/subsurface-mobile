// AI-generated (Claude)
import type { Configuration, Equipment } from '@/models/inventory';

export type Line = { label: string; section: string; gear?: string; packed: boolean };
export type Packing = { id: string; name: string; template: boolean; lines: Line[] };

export function paste(text: string, section = ''): Line[] {
  return text
    .split(/[\r\n]+/)
    .map((raw) =>
      raw
        .trim()
        .replace(
          /^(?:(?:[-–—*](?=\s)|[•●○◦▪▫‣⁃☐☑☒✅✔✓◯🔲🔘□■]|\[[ xX✓]?\]|\d+[.)](?=\s))\uFE0F?\s*)+/u,
          '',
        )
        .trim(),
    )
    .filter(Boolean)
    .map((label) => ({ label, section: section.trim(), packed: false }));
}

const key = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();

export function merge(lines: Line[]) {
  const seen = new Set<string>();
  const linked = new Set(lines.filter((l) => l.gear).map((l) => key(l.label)));
  return lines
    .filter((l) => {
      const name = key(l.label);
      const id = l.gear ?? 'text:' + name;
      if (seen.has(id) || (!l.gear && linked.has(name))) return false;
      seen.add(id);
      return true;
    })
    .map((l) => ({ ...l }));
}

export function compose(
  book: { packing?: Packing[]; items: Equipment[]; configurations: Configuration[] },
  templates: string[],
  configs: string[],
  gear: string[],
) {
  const lines = templates.flatMap((id) => {
    const t = book.packing?.find((p) => p.template && p.id === id);
    if (!t) throw Error('Unknown template');
    return t.lines.map((l) => ({ ...l, packed: false }));
  });
  const inventory = new Map(book.items.map((i) => [i.id, i.name]));
  function add(id: string, section: string, missing = false) {
    const label = inventory.get(id);
    if (!label && !missing) throw Error('Unknown equipment');
    lines.push({ gear: id, label: label || id, section, packed: false });
  }
  for (const id of configs) {
    const c = book.configurations.find((c) => c.id === id);
    if (!c) throw Error('Unknown configuration');
    for (const item of c.itemIds) add(item, c.name, true);
  }
  for (const id of gear) add(id, '');
  return merge(lines);
}

/** Updating an existing list preserves the position and state of each existing row. */
export function propose(existing: Line[], incoming: Line[]) {
  const extra = merge(incoming);
  const matches = new Map<string, Line[]>();
  for (const line of extra) {
    if (!line.gear) continue;
    const name = key(line.label);
    const group = matches.get(name) ?? [];
    group.push(line);
    matches.set(name, group);
  }
  const conflict = existing.find((l) => !l.gear && (matches.get(key(l.label))?.length ?? 0) > 1);
  if (conflict) return { lines: existing, conflict: conflict.label };
  const upgraded = existing.map((l) => {
    const linked = matches.get(key(l.label))?.[0];
    return !l.gear && linked ? { ...l, gear: linked.gear } : l;
  });
  // Reject colliding renames before merging. Distinct linked IDs may share a name.
  const seen = new Set<string>(),
    free = new Set<string>();
  const ids = new Set<string>();
  for (const l of upgraded) {
    if (l.gear && ids.has(l.gear)) return { lines: existing, conflict: l.label };
    if (l.gear) ids.add(l.gear);
    const name = key(l.label);
    if (free.has(name) || (!l.gear && seen.has(name)))
      return { lines: existing, conflict: l.label };
    seen.add(name);
    if (!l.gear) free.add(name);
  }
  return { lines: extra.length ? merge([...upgraded, ...extra]) : existing, conflict: undefined };
}

export type PackingCommand =
  | { kind: 'save'; list: Packing }
  | { kind: 'delete'; id: string }
  | { kind: 'reset'; id: string }
  | { kind: 'remove'; id: string; index: number }
  | { kind: 'check'; id: string; index: number; packed: boolean };

export function copyList(
  source: Packing,
  id: string,
  name: string,
  template = source.template,
): Packing {
  return { id, name, template, lines: source.lines.map((l) => ({ ...l, packed: false })) };
}
export function changeList(
  list: Packing,
  command: Exclude<PackingCommand, { kind: 'save' | 'delete' }>,
): Packing {
  if (command.kind === 'reset') {
    if (list.template) throw Error('Cannot reset a template');
    return copyList(list, list.id, list.name);
  }
  if (!list.lines[command.index]) throw Error('Invalid item index');
  const lines = list.lines.slice();
  if (command.kind === 'remove') lines.splice(command.index, 1);
  else {
    if (list.template) throw Error('Cannot check a template');
    lines[command.index] = { ...lines[command.index], packed: command.packed };
  }
  return { ...list, lines };
}
export function applyPacking(lists: Packing[], command: PackingCommand) {
  const id = command.kind === 'save' ? command.list.id : command.id;
  const index = lists.findIndex((l) => l.id === id);
  if (index < 0) {
    if (command.kind !== 'save') throw Error('Missing list');
    return [command.list, ...lists];
  }
  if (command.kind === 'delete') return lists.filter((l) => l.id !== id);
  const next = lists.slice();
  next[index] = command.kind === 'save' ? command.list : changeList(lists[index], command);
  return next;
}
