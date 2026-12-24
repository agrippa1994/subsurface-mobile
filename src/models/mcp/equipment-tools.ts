// AI-generated (Claude)
import forge from 'node-forge';
import { dateOk, money, statuses, type Equipment } from '@/models/inventory';
import { usage } from '../equipment';
import { indexGear, planAssignment } from '../gear';
import { ToolArgumentError, type Args } from './args';
import { diveRow } from './format';
import { defineTool, field, integer, type McpLogbook } from './tool';

function serviceRevision(item: Equipment) {
  const rows = (item.services ?? []).map(({ date, cost, notes }) => [date, cost, notes]);
  return forge.md.sha256
    .create()
    .update(JSON.stringify([item.id, rows]), 'utf8')
    .digest()
    .toHex();
}

function serviceResult(item: Equipment) {
  return { item, serviceRevision: serviceRevision(item) };
}

const itemFields = {
  name: field('Equipment display name'),
  status: { type: 'string', choices: statuses, description: 'Ownership or lifecycle status' },
  category: field('Equipment category'),
  manufacturer: field('Manufacturer'),
  model: field('Model'),
  serial: field('Serial number'),
  purchase: field('Purchase date YYYY-MM-DD'),
  price: field('Nonnegative decimal purchase amount, e.g. 125.50'),
  currency: field('Currency code'),
  notes: field('Equipment notes'),
  due: field('Next service date YYYY-MM-DD'),
  interval: field('Positive dive count between services'),
  suit: field('Default suit description'),
  weight: field('Default weight description'),
  cylinder: field('Default cylinder description'),
} as const;
const listEquipment = defineTool({
  name: 'list_equipment',
  title: 'List equipment',
  description:
    'All equipment including archived items, service history, usage, and named configurations. Use item UUIDs for assignments.',
  params: {},
  async run(_, book) {
    const index = indexGear(await book.listDives());
    const { items, configurations } = book.equipment();
    return {
      items: items.map((item) => {
        const { linked, ...stats } = usage(item, index);
        return {
          status: 'owned',
          ...item,
          serviceRevision: serviceRevision(item),
          usage: { ...stats, diveCount: linked.length, diveIds: linked.map((d) => d.id) },
        };
      }),
      configurations,
    };
  },
});
function checkItem(fields: Partial<Equipment>) {
  if (!Object.keys(fields).length)
    throw new ToolArgumentError('Provide equipment fields to change');
  if (fields.name !== undefined && !fields.name.trim())
    throw new ToolArgumentError('Name cannot be blank');
}
const createEquipment = defineTool({
  name: 'create_equipment',
  title: 'Create equipment',
  write: true,
  description: 'Create a new inventory item with a generated UUID. Defaults to owned.',
  params: itemFields,
  required: ['name'],
  async run(fields, book) {
    checkItem(fields);
    return { item: await book.saveItem(fields) };
  },
});
const updateEquipment = defineTool({
  name: 'update_equipment',
  title: 'Update equipment',
  write: true,
  description:
    'Patch an existing item by UUID. Omitted fields, service records and attachments stay unchanged. Clear optional text with an empty string.',
  params: { id: field('Equipment UUID from list_equipment'), ...itemFields },
  required: ['id'],
  async run({ id, ...fields }, book) {
    checkItem(fields);
    if (!id) throw new ToolArgumentError('Missing equipment UUID');
    return { item: await book.saveItem(fields, id) };
  },
});
const equipmentId = field('Equipment UUID from list_equipment');
const serviceFields = {
  date: field('Service date YYYY-MM-DD'),
  cost: field('Nonnegative decimal amount in the equipment currency, or empty to clear'),
  notes: field('Service notes, or empty to clear'),
  nextService: field('Next service date YYYY-MM-DD, or empty to clear the reminder'),
};
const serviceRef = {
  equipmentId,
  serviceIndex: integer('Zero-based position in the services array from list_equipment'),
  serviceRevision: field(
    'Current serviceRevision from list_equipment or the latest service result',
  ),
  expectedDate: field('Current date of that service from list_equipment, YYYY-MM-DD'),
};

function serviceHistory(
  book: McpLogbook,
  id: string,
  ref?: { serviceIndex: number; expectedDate: string; serviceRevision: string },
) {
  const item = book.equipment().items.find((item) => item.id === id);
  if (!item) throw new ToolArgumentError('Unknown equipment ID');
  const services = [...(item.services ?? [])];
  if (
    ref &&
    (serviceRevision(item) !== ref.serviceRevision ||
      services[ref.serviceIndex]?.date !== ref.expectedDate)
  )
    throw new ToolArgumentError('Service missing or changed. Refresh list_equipment.');
  return services;
}

function servicePatch({ nextService, ...changes }: Args<typeof serviceFields>) {
  if (changes.date !== undefined && !dateOk(changes.date))
    throw new ToolArgumentError('Invalid service date. Use YYYY-MM-DD.');
  if (changes.cost !== undefined && !money(changes.cost))
    throw new ToolArgumentError('Invalid service cost. Use a nonnegative decimal amount.');
  if (nextService && !dateOk(nextService))
    throw new ToolArgumentError('Invalid next service date. Use YYYY-MM-DD.');
  return { changes, reminder: nextService === undefined ? {} : { due: nextService } };
}

const addEquipmentService = defineTool({
  name: 'add_equipment_service',
  title: 'Add equipment service',
  write: true,
  description: 'Append a service record and optionally set the next service reminder.',
  params: { equipmentId, ...serviceFields },
  required: ['equipmentId', 'date'],
  async run({ equipmentId, ...fields }, book) {
    const services = serviceHistory(book, equipmentId);
    const { changes, reminder } = servicePatch(fields);
    services.push({ cost: '', notes: '', ...changes, date: fields.date });
    const item = await book.saveItem({ services, ...reminder }, equipmentId);
    return { ...serviceResult(item), serviceIndex: services.length - 1 };
  },
});

const updateEquipmentService = defineTool({
  name: 'update_equipment_service',
  title: 'Update equipment service',
  write: true,
  description: 'Patch one record from list_equipment. Omitted fields and reminders stay unchanged.',
  params: { ...serviceRef, ...serviceFields },
  required: ['equipmentId', 'serviceIndex', 'expectedDate', 'serviceRevision'],
  async run({ equipmentId, serviceIndex, expectedDate, serviceRevision, ...fields }, book) {
    if (!Object.keys(fields).length)
      throw new ToolArgumentError('Supply a service field to change');
    const services = serviceHistory(book, equipmentId, {
      serviceIndex,
      expectedDate,
      serviceRevision,
    });
    const { changes, reminder } = servicePatch(fields);
    services[serviceIndex] = { ...services[serviceIndex], ...changes };
    return serviceResult(await book.saveItem({ services, ...reminder }, equipmentId));
  },
});

const deleteEquipmentService = defineTool({
  name: 'delete_equipment_service',
  title: 'Delete equipment service',
  write: true,
  description:
    'Remove one service record. Keeps the reminder. Refresh list_equipment before further edits.',
  params: serviceRef,
  required: ['equipmentId', 'serviceIndex', 'expectedDate', 'serviceRevision'],
  async run({ equipmentId, serviceIndex, expectedDate, serviceRevision }, book) {
    const services = serviceHistory(book, equipmentId, {
      serviceIndex,
      expectedDate,
      serviceRevision,
    });
    services.splice(serviceIndex, 1);
    return serviceResult(await book.saveItem({ services }, equipmentId));
  },
});

const attachmentRef = {
  equipmentId,
  path: field('Exact item.files path from list_equipment'),
};
const byteOffset = integer('Decoded byte offset, initially zero');
const addEquipmentAttachment = defineTool({
  name: 'add_equipment_attachment',
  title: 'Add equipment photo or receipt',
  write: true,
  description:
    'Upload JPEG, PNG or a PDF receipt (32 MiB max). For multiple chunks set more=true except on the last call. Repeat equipmentId and kind with the returned uploadId and nextOffset as offset. A new upload replaces any unfinished upload.',
  params: {
    equipmentId,
    kind: { type: 'string', choices: ['photo', 'receipt'], description: 'Attachment category' },
    data: field('Standard padded Base64 for this chunk only, at most 512 KiB before encoding'),
    uploadId: field('Returned upload ID for continuation chunks only'),
    offset: byteOffset,
    more: { type: 'boolean', description: 'More chunks follow (default false)' },
  },
  required: ['equipmentId', 'kind', 'data'],
  run({ equipmentId, kind, data, uploadId, offset = 0, more = false }, book) {
    return book.uploadAttachment({
      equipmentId: equipmentId,
      kind: kind,
      data: data,
      uploadId,
      offset,
      more,
    });
  },
});
const getEquipmentAttachment = defineTool({
  name: 'get_equipment_attachment',
  title: 'Read equipment photo or receipt',
  description:
    'Get Base64 data, byte size and nextOffset. Decode each chunk separately and repeat with offset=nextOffset until null.',
  params: {
    ...attachmentRef,
    offset: byteOffset,
    length: integer('Bytes to read, default 524288', 1, 524288),
  },
  required: ['equipmentId', 'path'],
  run({ equipmentId, path, offset = 0, length = 524288 }, book) {
    return book.readAttachment(equipmentId, path, offset, length);
  },
});
const deleteEquipmentAttachment = defineTool({
  name: 'delete_equipment_attachment',
  title: 'Delete equipment attachment',
  write: true,
  description:
    'Detach a photo or receipt from one item. The file is deleted when no item refers to it.',
  params: attachmentRef,
  required: ['equipmentId', 'path'],
  run({ equipmentId, path }, book) {
    return book.removeAttachment(equipmentId, path);
  },
});

function knownEquipment(items: Equipment[], ids: string[]) {
  const known = new Set(items.map((i) => i.id));
  for (const id of ids)
    if (!known.has(id)) throw new ToolArgumentError('Unknown equipment ID: ' + id);
  return known;
}
const equipmentIds = {
  type: 'strings',
  description: 'Equipment UUIDs from list_equipment',
} as const;
const assignEquipment = defineTool({
  name: 'assign_equipment',
  title: 'Assign equipment to dives',
  write: true,
  description:
    'Add equipment to one or more dives by process-local ID. Optionally copy a configuration. Remove or replace only known gear. Never changes ordinary tags or recorded gas data.',
  params: {
    diveIds: { type: 'integers', description: 'Dive IDs from list_dives' },
    equipmentIds,
    configurationId: field('Configuration UUID to copy'),
    mode: {
      type: 'string',
      choices: ['add', 'remove', 'replace'],
      description: 'Defaults to add. Replace with [] to clear known equipment.',
    },
  },
  required: ['diveIds'],
  async run({ diveIds, equipmentIds, configurationId, mode = 'add' }, book) {
    if (!diveIds.length) throw new ToolArgumentError('Choose at least one dive');
    const { items, configurations } = book.equipment();
    const config = configurations.find((c) => c.id === configurationId);
    if (configurationId !== undefined && !config)
      throw new ToolArgumentError('Unknown configuration');
    const ids = [
      ...new Set([...(equipmentIds ?? []), ...(config?.itemIds ?? [])].map((i) => i.toLowerCase())),
    ];
    if (!ids.length && (mode !== 'replace' || equipmentIds === undefined))
      throw new ToolArgumentError('Supply equipmentIds or a configuration');
    const known = knownEquipment(items, ids);
    const dives = new Map((await book.listDives()).map((d) => [d.id, d]));
    const targets = diveIds.map((id) => {
      const dive = dives.get(id);
      if (!dive) throw new ToolArgumentError('Unknown dive ID: ' + id);
      return dive;
    });
    const changes = planAssignment(targets, ids, mode, known);
    return {
      updated: changes.length,
      // A retry may have no tag differences but still need to flush a failed save.
      dives: (await book.editDives(changes)).map(diveRow),
    };
  },
});

export const equipmentTools = [
  listEquipment,
  createEquipment,
  updateEquipment,
  addEquipmentService,
  updateEquipmentService,
  deleteEquipmentService,
  addEquipmentAttachment,
  getEquipmentAttachment,
  deleteEquipmentAttachment,
  assignEquipment,
];
