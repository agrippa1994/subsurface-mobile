// AI-generated (Claude)
import { setPersistTarget, schedulePersist, persistTarget } from '../logbook-persist';
import { saveToXML, updateDive, listDives, undo } from '../../../modules/ssrf-core/src';
import { it, expect, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { McpHandler } from '@/models/mcp/protocol';
import { ensureLogbook, equipmentBook, storageQueue } from '../logbook-file';
import { startMcpServer, stopMcpServer, setMcpEdits } from './server';

const root = vi.hoisted(() => ({ path: '', handler: undefined as McpHandler | undefined }));
vi.mock('expo', async () => ({ uuid: { v4: (await import('node:crypto')).randomUUID } }));
vi.mock('expo-file-system', async () =>
  (await import('../../../tests/harness/filesystem')).filesystem(root),
);
vi.mock('expo-constants', () => ({ default: {} }));
vi.mock('react-native', () => ({ AppState: { addEventListener: vi.fn() } }));
vi.mock('@/lib/diagnostics', () => ({ recordProblem: vi.fn() }));
// As the real load: the first request opens the working logbook.
vi.mock('@/queries/logbook', () => ({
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
const history = vi.hoisted(() => ({ revision: 0 }));
vi.mock('../../../modules/ssrf-core/src', () => ({
  listDives: vi.fn(() => []),
  getDive: vi.fn(),
  listDiveSites: () => [],
  getStatistics: vi.fn(),
  updateDive: vi.fn(),
  undo: vi.fn(),
  getHistoryState: () => ({ revision: history.revision }),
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
  vi.mocked(updateDive).mockReset();
  vi.mocked(undo).mockReset();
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
    schedulePersist();
    const failed = await call('assign_equipment', args);
    expect(failed.isError).toBe(true);
    expect(failed.content[0].text).toMatch(/saving failed/);
    expect((await call('assign_equipment', args)).structuredContent.updated).toBe(0);
    expect(saveToXML).toHaveBeenCalledTimes(2);
    expect(updateDive).not.toHaveBeenCalled();
  } finally {
    cleanup();
  }
});

it('undoes the dives already changed when one in the middle fails', async () => {
  try {
    const id = await serve('mcp-rollback-');
    vi.mocked(listDives).mockReturnValue([diveWith(1), diveWith(2), diveWith(3)]);
    vi.mocked(updateDive).mockImplementation((dive) => {
      if (dive === 2) throw Error('core refused');
      history.revision++;
      return diveWith(dive);
    });
    const result = await call('assign_equipment', { diveIds: [1, 2, 3], equipmentIds: [id] });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/No dives were changed/);
    expect(updateDive).toHaveBeenCalledTimes(2);
    expect(undo).toHaveBeenCalledTimes(1);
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
    expect(updateDive).not.toHaveBeenCalled();
    expect(equipmentBook().items.map((i) => i.name)).toEqual(['Wing']);
    // Opening another book also revoked the permission to edit.
    expect((await call('assign_equipment', { diveIds: [42], equipmentIds: [id] })).isError).toBe(
      true,
    );
  } finally {
    cleanup();
  }
});
