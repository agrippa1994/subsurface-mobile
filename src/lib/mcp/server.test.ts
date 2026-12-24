// AI-generated (Claude)
import { setPersistTarget, markChanged, persistTarget } from '../logbook-persist';
import { saveToXML, updateDives, listDives } from '../../../modules/ssrf-core/src';
import { it, expect, vi } from 'vitest';
import { mkdtempSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import { File } from 'expo-file-system';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { McpHandler } from '@/models/mcp/protocol';
import { ensureLogbook, storageQueue } from '../logbook-file';
import { equipmentBook } from '../equipment-book';
import { startMcpServer, stopMcpServer, setMcpEdits } from './server';

const root = vi.hoisted(() => ({ path: '', handler: undefined as McpHandler | undefined }));
vi.mock('expo', async () => ({ uuid: { v4: (await import('node:crypto')).randomUUID } }));
vi.mock('expo-file-system', async () =>
  (await import('../../../tests/harness/filesystem')).filesystem(root),
);
vi.mock('expo-constants', () => ({ default: {} }));
const images = vi.hoisted(() => ({
  size: vi.fn(async () => ({ width: 1, height: 1 })),
  render: vi.fn(async () => ({ release() {} })),
}));
vi.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: () => ({ renderAsync: images.render, release() {} }) },
}));
vi.mock('react-native', () => ({
  Image: { getSize: images.size },
  AppState: { addEventListener: vi.fn() },
}));
vi.mock('@/lib/diagnostics', () => ({ recordProblem: vi.fn() }));
// As the real load: the first request opens the working logbook.
vi.mock('@/lib/logbook-load', () => ({
  ensureLogbookLoaded: async () => {
    const path = join(root.path, 'logbook', 'logbook.ssrf');
    if (persistTarget() === null) setPersistTarget(path);
    return { path };
  },
}));
vi.mock('../../../modules/http-server/src', () => ({
  startServer: async (port: number, handler: McpHandler) => {
    root.handler = handler;
    return { port, stop: async () => {} };
  },
}));
vi.mock('../../../modules/ssrf-core/src', () => ({
  listDives: vi.fn(() => []),
  getDive: vi.fn(),
  listDiveSites: () => [],
  getStatistics: vi.fn(),
  updateDives: vi.fn(),
  saveToXML: vi.fn(),
}));

async function call(name: string, args: Record<string, unknown> = {}) {
  const response = await root.handler!({
    id: '1',
    method: 'POST',
    path: '/mcp',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  return JSON.parse(response.body!).result;
}
it('guards the live adapter, persists inventory and revokes queued writes on stop', async () => {
  root.path = mkdtempSync(join(tmpdir(), 'mcp-gear-'));
  try {
    ensureLogbook();
    startMcpServer();
    await vi.waitFor(() => expect(root.handler).toBeDefined());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await call('create_equipment', { name: 'Wing' })).isError).toBe(true);
    setMcpEdits(true);
    const result = await call('create_equipment', { name: 'Wing', category: 'BCD' });
    const id = result.structuredContent.item.id;
    expect(
      (await call('update_equipment', { id, status: 'retired' })).structuredContent.item.category,
    ).toBe('BCD');
    expect((await call('update_equipment', { id, price: '-5' })).isError).toBe(true);
    expect(equipmentBook().items).toEqual([
      { id, name: 'Wing', category: 'BCD', status: 'retired' },
    ]);
    const block = Promise.withResolvers<void>();
    const blocked = storageQueue(() => block.promise);
    const queued = call('create_equipment', { name: 'Stale' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopMcpServer();
    block.resolve();
    await blocked;
    expect((await queued).isError).toBe(true);
    expect(equipmentBook().items).toHaveLength(1);
  } finally {
    stopMcpServer();
    rmSync(root.path, { recursive: true, force: true });
  }
});

async function serve(prefix: string) {
  root.path = mkdtempSync(join(tmpdir(), prefix));
  root.handler = undefined;
  vi.mocked(updateDives).mockReset();
  vi.mocked(saveToXML).mockReset();
  setPersistTarget(null);
  ensureLogbook();
  startMcpServer();
  await vi.waitFor(() => expect(root.handler).toBeDefined());
  await new Promise((resolve) => setTimeout(resolve, 0));
  setMcpEdits(true);
  const item = (await call('create_equipment', { name: 'Wing' })).structuredContent.item;
  return item.id as string;
}
function cleanup() {
  setPersistTarget(null);
  stopMcpServer();
  rmSync(root.path, { recursive: true, force: true });
}
const diveWith = (id: number, tags: string[] = []) =>
  ({ id, number: id, when: 1e9 + id, tags, durationSec: 60 }) as never;

it('flushes a failed save on retry even when every assignment already exists', async () => {
  try {
    const id = await serve('mcp-retry-');
    const dives = Array.from({ length: 93 }, (_, i) => diveWith(i, ['gear:' + id]));
    vi.mocked(listDives).mockReturnValue(dives);
    const args = { diveIds: dives.map((_, i) => i), equipmentIds: [id] };
    vi.mocked(saveToXML).mockImplementationOnce(() => {
      throw Error('disk full');
    });
    markChanged();
    const failed = await call('assign_equipment', args);
    expect(failed.isError).toBe(true);
    expect(failed.content[0].text).toMatch(/saving failed/);
    expect((await call('assign_equipment', args)).structuredContent.updated).toBe(0);
    expect(saveToXML).toHaveBeenCalledTimes(2);
    expect(updateDives).not.toHaveBeenCalled();
  } finally {
    cleanup();
  }
});

it('sends an assignment as one batch, and says nothing changed when it is refused', async () => {
  try {
    const id = await serve('mcp-batch-');
    vi.mocked(listDives).mockReturnValue([diveWith(1), diveWith(2), diveWith(3)]);
    vi.mocked(updateDives).mockImplementationOnce(() => {
      throw Error('core refused');
    });
    const args = { diveIds: [1, 2, 3], equipmentIds: [id] };
    const result = await call('assign_equipment', args);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/No dives were changed/);
    expect(saveToXML).not.toHaveBeenCalled();

    vi.mocked(updateDives).mockImplementationOnce((rows) => rows.map((row) => diveWith(row.id)));
    expect((await call('assign_equipment', args)).structuredContent.updated).toBe(3);
    expect(vi.mocked(updateDives).mock.calls[1][0].map((row) => row.id)).toEqual([1, 2, 3]);
    expect(saveToXML).toHaveBeenCalledOnce();
  } finally {
    cleanup();
  }
});

it('never runs a queued edit against a logbook opened after it was sent', async () => {
  try {
    const id = await serve('mcp-session-');
    // Dive 42 exists in both books.
    vi.mocked(listDives).mockReturnValue([diveWith(42)]);
    const block = Promise.withResolvers<void>();
    const blocked = storageQueue(() => block.promise);
    // Holds the MCP queue on the storage queue, so the edit waits behind it.
    const holder = call('update_equipment', { id, name: 'Held' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const queued = call('assign_equipment', { diveIds: [42], equipmentIds: [id] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const original = persistTarget();
    setPersistTarget('/another/book.ssrf');
    setPersistTarget(original);
    block.resolve();
    await blocked;
    expect((await holder).isError).toBe(true);
    const result = await queued;
    expect(result.isError).toBe(true);
    expect(updateDives).not.toHaveBeenCalled();
    expect(equipmentBook().items.map((i) => i.name)).toEqual(['Wing']);
    // Opening another book also revoked the permission to edit.
    expect((await call('assign_equipment', { diveIds: [42], equipmentIds: [id] })).isError).toBe(
      true,
    );
  } finally {
    cleanup();
  }
});

it('records, edits and removes individual services without losing the reminder', async () => {
  try {
    const equipmentId = await serve('mcp-services-');
    const date = '2026-12-21';
    const add = { equipmentId, date };

    const first = { date, cost: '', notes: '' };
    const due = '2027-12-21';
    expect((await call('add_equipment_service', add)).structuredContent.serviceIndex).toBe(0);
    const second = { date, cost: '85.00', notes: 'Seals' };
    const added = await call('add_equipment_service', { equipmentId, ...second, nextService: due });
    const ref = {
      equipmentId,
      serviceIndex: 0,
      expectedDate: date,
      serviceRevision: added.structuredContent.serviceRevision,
    };
    expect(equipmentBook().items[0]).toMatchObject({ services: [first, second], due });
    const target = { ...ref, serviceIndex: 1 };
    const changed = await call('update_equipment_service', {
      ...target,
      notes: 'New seals',
      date: '2026-12-22',
    });
    ref.serviceRevision = changed.structuredContent.serviceRevision;
    const updated = { ...second, notes: 'New seals', date: '2026-12-22' };
    expect(equipmentBook().items[0]).toMatchObject({ services: [first, updated], due });
    expect((await call('delete_equipment_service', target)).isError).toBe(true);
    expect((await call('delete_equipment_service', { ...ref, serviceIndex: 2 })).isError).toBe(
      true,
    );
    expect((await call('update_equipment_service', ref)).isError).toBe(true);
    for (const invalid of [{ date: '2026-02-29' }, { cost: '-1' }, { nextService: 'tomorrow' }]) {
      expect((await call('add_equipment_service', { ...add, ...invalid })).isError).toBe(true);
    }
    expect(equipmentBook().items[0]).toMatchObject({ services: [first, updated], due });
    await call('delete_equipment_service', ref);
    expect(equipmentBook().items[0]).toMatchObject({ name: 'Wing', services: [updated], due });
    setMcpEdits(false);
    const current = { ...ref, expectedDate: updated.date };
    expect((await call('add_equipment_service', add)).isError).toBe(true);
    expect((await call('update_equipment_service', { ...current, cost: '0' })).isError).toBe(true);
    expect((await call('delete_equipment_service', current)).isError).toBe(true);
    expect(equipmentBook().items[0].services).toEqual([updated]);
  } finally {
    cleanup();
  }
});

it('round trips equipment attachments, scopes paths to their item and gates writes', async () => {
  try {
    const equipmentId = await serve('mcp-files-');
    const other = (await call('create_equipment', { name: 'Mask' })).structuredContent.item.id;
    const data = png;
    const photo = { equipmentId, kind: 'photo', data };
    const added = await call('add_equipment_attachment', photo);
    const path = added.structuredContent.path;
    expect(path).toMatch(/^attachments\/equipment\/.+\.png$/);
    const ref = { equipmentId, path };
    expect(equipmentBook().attachments).toEqual([path]);
    for (const bad of [
      { ...ref, equipmentId: other },
      { ...ref, path: '../logbook.ssrf' },
    ]) {
      expect((await call('get_equipment_attachment', bad)).isError).toBe(true);
      expect((await call('delete_equipment_attachment', bad)).isError).toBe(true);
    }
    setMcpEdits(false);
    expect((await call('add_equipment_attachment', photo)).isError).toBe(true);
    expect((await call('delete_equipment_attachment', ref)).isError).toBe(true);
    const read = await call('get_equipment_attachment', ref);
    expect(read.structuredContent).toMatchObject({ data, nextOffset: null });
    setMcpEdits(true);
    await call('delete_equipment_attachment', ref);
    expect(equipmentBook().attachments).toEqual([]);
    expect(equipmentBook().items.find((i) => i.id === equipmentId)?.files).toEqual([]);
    expect((await call('get_equipment_attachment', ref)).isError).toBe(true);
  } finally {
    cleanup();
  }
});

it('stages chunks, checks signatures and invalidates incomplete uploads on revoke', async () => {
  try {
    const equipmentId = await serve('mcp-upload-');
    const upload = (args: Record<string, unknown>) =>
      call('add_equipment_attachment', { equipmentId, kind: 'receipt', ...args });
    const pdf = pdfFixture();
    const data = pdf.subarray(0, 8).toString('base64');
    for (const invalid of [{ data: '!bad' }, { data: 'YWJj' }, { kind: 'photo', data }]) {
      expect((await upload(invalid)).isError).toBe(true);
    }
    const start = async () => (await upload({ data, more: true })).structuredContent;
    const stale = await start();
    expect(staged()).toEqual([stale.uploadId]);
    setMcpEdits(false);
    expect(staged()).toEqual([]);
    setMcpEdits(true);
    expect((await upload({ data, uploadId: stale.uploadId, offset: 8 })).isError).toBe(true);
    const { uploadId, nextOffset } = await start();
    expect(nextOffset).toBe(8);
    expect((await upload({ data, uploadId, offset: 7 })).isError).toBe(true);
    expect(equipmentBook().attachments).toEqual([]);
    const tail = pdf.subarray(8).toString('base64');
    const { path } = (await upload({ data: tail, uploadId, offset: nextOffset })).structuredContent;
    expect(path).toMatch(/^attachments\/receipts\/.+\.pdf$/);
    const ref = { equipmentId, path };
    const first = await call('get_equipment_attachment', { ...ref, length: 8 });
    expect(first.structuredContent).toMatchObject({ data, nextOffset: 8 });
    const last = await call('get_equipment_attachment', { ...ref, offset: 8 });
    expect(last.structuredContent).toMatchObject({ data: tail, nextOffset: null });
  } finally {
    cleanup();
  }
});

const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const staging = () => join(root.path, 'mcp-equipment-uploads');
const staged = () => readdirSync(staging());

function pdfFixture() {
  let pdf = '%PDF-1.7\n';
  const offsets = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << >> >>',
  ].map((object, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const start = pdf.length;
  pdf += 'xref\n0 4\n0000000000 65535 f \n';
  for (const offset of offsets) pdf += String(offset).padStart(10, '0') + ' 00000 n \n';
  return Buffer.from(pdf + `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
}

it('rejects repeated same-day deletes and intervening edits until refreshed', async () => {
  try {
    const equipmentId = await serve('mcp-history-');
    const date = '2026-03-29';
    for (const notes of ['A', 'B'])
      await call('add_equipment_service', { equipmentId, date, notes });
    vi.mocked(listDives).mockReturnValue([]);
    const reference = async () => ({
      equipmentId,
      expectedDate: date,
      serviceIndex: 0,
      serviceRevision: (await call('list_equipment')).structuredContent.items[0].serviceRevision,
    });
    const ref = await reference();
    const deleted = await call('delete_equipment_service', ref);
    expect((await call('delete_equipment_service', ref)).isError).toBe(true);
    const fresh = await reference();
    expect(fresh.serviceRevision).toBe(deleted.structuredContent.serviceRevision);
    await call('update_equipment_service', { ...fresh, notes: 'C' });
    expect((await call('update_equipment_service', { ...fresh, notes: 'D' })).isError).toBe(true);
    expect(equipmentBook().items[0].services).toEqual([{ date, notes: 'C', cost: '' }]);
    await call('delete_equipment_service', await reference());
    expect(equipmentBook().items[0].services).toEqual([]);
  } finally {
    cleanup();
  }
});

it('rejects a queued download across sessions even with matching item and path', async () => {
  try {
    const equipmentId = await serve('mcp-read-session-');
    const { path } = (
      await call('add_equipment_attachment', { equipmentId, kind: 'photo', data: png })
    ).structuredContent;
    const queued = call('get_equipment_attachment', { equipmentId, path });
    setPersistTarget('/another/book.ssrf');
    writeFileSync(join(root.path, 'logbook', path), 'different bytes');
    expect((await queued).isError).toBe(true);
    expect(
      (await call('get_equipment_attachment', { equipmentId, path })).structuredContent.data,
    ).toBe(Buffer.from('different bytes').toString('base64'));
  } finally {
    cleanup();
  }
});

it('preserves the pending upload on creation failure and removes abandoned files on restart', async () => {
  try {
    const equipmentId = await serve('mcp-cleanup-');
    const start = () =>
      call('add_equipment_attachment', { equipmentId, kind: 'photo', data: png, more: true });
    const first = (await start()).structuredContent;
    const create = vi.spyOn(File.prototype, 'create').mockImplementationOnce(() => {
      throw Error('disk full');
    });
    try {
      expect((await start()).isError).toBe(true);
      expect(staged()).toEqual([first.uploadId]);
    } finally {
      create.mockRestore();
    }
    const second = (await start()).structuredContent;
    expect(staged()).toEqual([second.uploadId]);
    stopMcpServer();
    expect(staged()).toEqual([]);
    writeFileSync(join(staging(), 'abandoned'), 'partial receipt');
    root.handler = undefined;
    startMcpServer();
    await vi.waitFor(() => expect(root.handler).toBeDefined());
    expect(staged()).toEqual([]);
  } finally {
    cleanup();
  }
});

it('rejects broken files and cleans staged bytes on decoder or final save failure', async () => {
  try {
    const equipmentId = await serve('mcp-invalid-');
    const send = (data: string, extra = {}) =>
      call('add_equipment_attachment', { equipmentId, kind: 'photo', data, ...extra });
    const before = equipmentBook().revision;
    for (const header of ['ffd8ff', '89504e470d0a1a0a', '255044462d312e370a2525454f46']) {
      expect(
        (await send(Buffer.from(header, 'hex').toString('base64'), { kind: 'receipt' })).isError,
      ).toBe(true);
    }
    const image = Buffer.from(png, 'base64');
    const start = async () => {
      const { uploadId, nextOffset } = (
        await send(image.subarray(0, 12).toString('base64'), { more: true })
      ).structuredContent;
      return { uploadId, offset: nextOffset };
    };
    expect((await send(image.subarray(12, -2).toString('base64'), await start())).isError).toBe(
      true,
    );
    images.render.mockRejectedValueOnce(Error('Cannot decode'));
    expect((await send(png)).isError).toBe(true);
    const copy = vi.spyOn(File.prototype, 'copySync').mockImplementationOnce(() => {
      throw Error('disk full');
    });
    try {
      expect((await send(png)).isError).toBe(true);
      expect(copy).toHaveBeenCalledOnce();
    } finally {
      copy.mockRestore();
    }
    expect(staged()).toEqual([]);
    expect(equipmentBook().revision).toBe(before);
    const complete = await send(image.subarray(12).toString('base64'), await start());
    const ref = { equipmentId, path: complete.structuredContent.path };
    expect((await call('get_equipment_attachment', ref)).structuredContent.data).toBe(png);
    expect(staged()).toEqual([]);
  } finally {
    cleanup();
  }
});
