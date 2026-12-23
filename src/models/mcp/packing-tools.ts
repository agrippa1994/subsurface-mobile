// AI-generated (Claude)
import forge from 'node-forge';
import {
  propose,
  compose,
  paste,
  applyPacking,
  copyList,
  type PackingCommand,
} from '@/models/packing';
import { ToolArgumentError } from './args';
import { defineTool, field, integer, type McpLogbook } from './tool';

function access(book: McpLogbook) {
  if (!book.packing) throw new ToolArgumentError('Packing lists unavailable');
  return book.packing;
}
const sources = ['name', 'templates', 'configurations', 'gear', 'text', 'section'];
const fields = {
  template: sources,
  trip: sources,
  edit: ['id', ...sources],
  duplicate: ['id', 'name'],
  reset: ['id', 'confirm'],
  remove: ['id', 'index'],
  check: ['id', 'index', 'packed'],
};
function packingRevision(revision: string) {
  return forge.md.sha256.create().update(revision, 'utf8').digest().toHex();
}

const listPacking = defineTool({
  name: 'list_packing',
  title: 'Packing lists',
  description:
    'Read templates, trips, item order, progress and current revision. Use list_equipment for configuration and gear IDs.',
  params: {},
  run(_, book) {
    const { packing, revision } = access(book).read();
    return {
      revision: packingRevision(revision),
      lists: packing.map((l) => ({
        ...l,
        total: l.lines.length,
        packed: l.lines.filter((i) => i.packed).length,
      })),
    };
  },
});
const editPacking = defineTool({
  name: 'edit_packing',
  title: 'Edit packing list',
  write: true,
  description:
    'Create a template or trip from selected sources, append or rename with edit, remove or check a zero-based line, duplicate unchecked, or reset. Refresh list_packing before each edit.',
  params: {
    action: {
      type: 'string',
      choices: ['template', 'trip', 'edit', 'remove', 'check', 'duplicate', 'reset'] as const,
      description: 'Operation',
    },
    revision: field('list_packing revision'),
    id: field('Existing list ID'),
    name: field('Name required for creation or duplication'),
    templates: { type: 'strings', description: 'Template IDs' },
    configurations: { type: 'strings', description: 'Configuration IDs' },
    gear: { type: 'strings', description: 'Equipment IDs' },
    text: field('Multiline additions'),
    section: field('Section for additions'),
    index: integer('Zero-based line'),
    packed: { type: 'boolean', description: 'Desired check state' },
    confirm: { type: 'boolean', description: 'Required true for reset' },
  },
  required: ['action', 'revision'],
  async run(a, book) {
    const api = access(book);
    const allowed = ['action', 'revision', ...fields[a.action]];
    if (Object.keys(a).some((k) => !allowed.includes(k)))
      throw new ToolArgumentError('Unexpected parameter for operation');
    const data = api.read();
    if (packingRevision(data.revision) !== a.revision)
      throw new ToolArgumentError('Refresh list_packing');
    const old = data.packing.find((l) => l.id === a.id);
    const create = a.action === 'template' || a.action === 'trip';
    if (!create && !old) throw new ToolArgumentError('Invalid list ID');
    const id = old?.id ?? api.newId();
    const name = (a.name ?? (a.action === 'duplicate' ? '' : old?.name))?.trim();
    if (!name) throw new ToolArgumentError('Missing name');
    let command: PackingCommand;
    switch (a.action) {
      case 'reset':
        if (!a.confirm) throw new ToolArgumentError('Confirm reset');
        command = { kind: 'reset', id };
        break;
      case 'check':
        if (a.index === undefined || a.packed === undefined)
          throw new ToolArgumentError('Specify index and packed');
        command = { kind: 'check', id, index: a.index, packed: a.packed };
        break;
      case 'remove':
        if (a.index === undefined) throw new ToolArgumentError('Specify index');
        command = { kind: 'remove', id, index: a.index };
        break;
      case 'duplicate':
        if (!old) throw new ToolArgumentError('Missing original');
        command = { kind: 'save', list: copyList(old, api.newId(), name) };
        break;
      default: {
        const added = compose(data, a.templates ?? [], a.configurations ?? [], a.gear ?? []);
        const result = propose(old?.lines ?? [], [
          ...added.map((l) => ({ ...l, section: a.section?.trim() || l.section })),
          ...paste(a.text ?? '', a.section),
        ]);
        if (result.conflict) throw new ToolArgumentError('Resolve duplicate: ' + result.conflict);
        command = {
          kind: 'save',
          list: {
            id,
            name,
            template: old?.template ?? a.action === 'template',
            lines: result.lines,
          },
        };
      }
    }
    const next = applyPacking(data.packing, command);
    await api.save(data.revision, next);
    const savedId = command.kind === 'save' ? command.list.id : id;
    return { list: next.find((l) => l.id === savedId) };
  },
});
export const packingTools = [listPacking, editPacking];
