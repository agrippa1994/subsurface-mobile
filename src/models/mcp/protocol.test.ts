// AI-generated (Claude)
// The HTTP and JSON-RPC side of the MCP server, against a stub logbook. The
// tools themselves run against the real core in tests/mcp-server.test.ts.

import { describe, expect, it } from 'vitest';

import type { HttpRequest } from '../../../modules/http-server/src/HttpServer.types';
import { createMcpHandler, PROTOCOL_VERSIONS } from './protocol';
import type { McpLogbook } from './tools';

const stub: McpLogbook = {
  assertSession() {},
  canWrite: () => false,
  uploadAttachment: () => {
    throw Error('Unexpected attachment operation');
  },
  readAttachment: () => {
    throw Error('Unexpected attachment operation');
  },
  removeAttachment: () => {
    throw Error('Unexpected attachment operation');
  },
  packing: {
    read: () => ({ revision: 'v', packing: [], items: [], configurations: [] }),
    newId: () => 'unused',
    save: async () => {
      throw Error('unexpected write');
    },
  },
  equipment: () => ({ items: [], configurations: [] }),
  saveItem: async () => {
    throw Error('unexpected write');
  },
  editDives: async () => {
    throw Error('unexpected write');
  },
  listDives: () => [],
  getDive: () => {
    throw new Error('No dive with id 1');
  },
  listDiveSites: () => [],
  getStatistics: () => {
    throw new Error('not used');
  },
  exportDiveCsv: () => '',
  gradientFactors: () => ({ gfLow: 30, gfHigh: 75 }),
};

const handler = createMcpHandler(stub, { name: 'test', title: 'Test', version: '1.0.0' });

function request(overrides: Partial<HttpRequest> = {}): HttpRequest {
  return {
    id: '1',
    method: 'POST',
    path: '/mcp',
    headers: { host: '192.168.1.20:8765', 'content-type': 'application/json' },
    body: '',
    ...overrides,
  };
}

async function rpc(message: unknown) {
  const response = await handler(request({ body: JSON.stringify(message) }));
  return { ...response, json: response.body ? JSON.parse(response.body) : undefined };
}

describe('MCP over HTTP', () => {
  it('negotiates the protocol version and announces tools', async () => {
    const reply = await rpc({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'c', version: '1' },
      },
    });
    expect(reply.status).toBe(200);
    expect(reply.headers?.['Content-Type']).toBe('application/json');
    expect(reply.json).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'test', version: '1.0.0' },
      },
    });
  });

  it('offers its newest version to a client asking for one it does not know', async () => {
    const reply = await rpc({
      jsonrpc: '2.0',
      id: 'a',
      method: 'initialize',
      params: { protocolVersion: '1999-01-01' },
    });
    expect(reply.json.result.protocolVersion).toBe(PROTOCOL_VERSIONS[0]);
  });

  it('acknowledges notifications with 202 and no body', async () => {
    const reply = await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
    expect(reply.status).toBe(202);
    expect(reply.body).toBeUndefined();
  });

  it('distinguishes mutating tools from queries', async () => {
    const reply = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
    const tools = reply.json.result.tools as {
      name: string;
      inputSchema: { type: string };
      annotations: { readOnlyHint: boolean };
    }[];
    expect(tools.map((tool) => tool.name)).toEqual([
      'list_dives',
      'get_dive',
      'get_statistics',
      'list_dive_sites',
      'export_dive_csv',
      'list_packing',
      'edit_packing',
      'list_equipment',
      'create_equipment',
      'update_equipment',
      'add_equipment_service',
      'update_equipment_service',
      'delete_equipment_service',
      'add_equipment_attachment',
      'get_equipment_attachment',
      'delete_equipment_attachment',
      'assign_equipment',
      'edit_dive',
    ]);
    for (const name of ['update_equipment_service', 'delete_equipment_service']) {
      expect(tools.find((tool) => tool.name === name)?.inputSchema).toMatchObject({
        required: ['equipmentId', 'serviceIndex', 'expectedDate', 'serviceRevision'],
      });
    }
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.annotations.readOnlyHint).toBe(
        ![
          'edit_packing',
          'create_equipment',
          'update_equipment',
          'add_equipment_service',
          'update_equipment_service',
          'delete_equipment_service',
          'add_equipment_attachment',
          'delete_equipment_attachment',
          'assign_equipment',
          'edit_dive',
        ].includes(tool.name),
      );
    }
  });

  it('answers ping, and unknown methods with -32601', async () => {
    expect((await rpc({ jsonrpc: '2.0', id: 3, method: 'ping' })).json.result).toEqual({});
    expect((await rpc({ jsonrpc: '2.0', id: 4, method: 'sampling/nope' })).json.error.code).toBe(
      -32601,
    );
  });

  it('reports a failing tool in the result, so the model can correct the call', async () => {
    const failing = await rpc({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'get_dive', arguments: { id: 1 } },
    });
    expect(failing.json.result).toEqual({
      content: [{ type: 'text', text: 'No dive with id 1' }],
      isError: true,
    });

    const badArgs = await rpc({
      jsonrpc: '2.0',
      id: 6,
      method: 'tools/call',
      params: { name: 'list_dives', arguments: { from: 'last tuesday' } },
    });
    expect(badArgs.json.result.isError).toBe(true);
    expect(badArgs.json.result.content[0].text).toMatch(/^Invalid arguments: "from"/);
  });

  it('checks arguments against the published schema', async () => {
    const call = async (name: string, args: Record<string, unknown>) =>
      (
        await rpc({
          jsonrpc: '2.0',
          id: 11,
          method: 'tools/call',
          params: { name, arguments: args },
        })
      ).json.result as { isError?: boolean; content: { text: string }[] };

    expect((await call('list_dives', { colour: 'blue' })).content[0].text).toMatch(
      /Unknown argument "colour"/,
    );
    expect((await call('list_dives', { limit: 0 })).content[0].text).toMatch(
      /"limit" must be between 1/,
    );
    expect((await call('list_dives', { limit: 2.5 })).content[0].text).toMatch(/integer/);
    expect((await call('list_dives', { order: 'random' })).content[0].text).toMatch(
      /newest, oldest/,
    );
    expect((await call('get_statistics', { groupBy: ['weekday'] })).isError).toBe(true);
    // null is how some clients leave an optional argument out.
    expect((await call('list_dives', { limit: null })).isError).toBeUndefined();
  });

  it('rejects an unknown tool as invalid params', async () => {
    const reply = await rpc({
      jsonrpc: '2.0',
      id: 7,
      method: 'tools/call',
      params: { name: 'drop_logbook', arguments: {} },
    });
    expect(reply.json.error.code).toBe(-32602);
  });

  it('answers a batch with the replies to its requests only', async () => {
    const reply = await rpc([
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 8, method: 'ping' },
    ]);
    expect(reply.json).toEqual([{ jsonrpc: '2.0', id: 8, result: {} }]);
  });

  it('turns away what is not a JSON-RPC POST to /mcp', async () => {
    const get = await handler(request({ method: 'GET' }));
    expect(get.status).toBe(405);
    expect(get.headers?.Allow).toBe('POST');
    expect((await handler(request({ method: 'DELETE' }))).status).toBe(405);
    expect((await handler(request({ path: '/' }))).status).toBe(404);
    expect(
      (await handler(request({ headers: { host: 'x', 'content-type': 'text/plain' }, body: '{}' })))
        .status,
    ).toBe(415);
    const garbage = await handler(request({ body: '{nope' }));
    expect(garbage.status).toBe(400);
    expect(JSON.parse(garbage.body ?? '').error.code).toBe(-32700);
  });

  it('accepts a query string and a trailing slash on the endpoint', async () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' });
    expect((await handler(request({ path: '/mcp/?x=1', body }))).status).toBe(200);
  });

  it('refuses requests from a web page on another origin', async () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'ping' });
    const foreign = await handler(
      request({
        body,
        headers: {
          host: '192.168.1.20:8765',
          'content-type': 'application/json',
          origin: 'https://evil.example',
        },
      }),
    );
    expect(foreign.status).toBe(403);

    const sameOrigin = await handler(
      request({
        body,
        headers: {
          host: '192.168.1.20:8765',
          'content-type': 'application/json',
          origin: 'http://192.168.1.20:8765',
        },
      }),
    );
    expect(sameOrigin.status).toBe(200);
  });
});

it('refuses writes while read-only', async () => {
  const reply = await rpc({
    jsonrpc: '2.0',
    id: 10,
    method: 'tools/call',
    params: { name: 'create_equipment', arguments: { name: 'Wing' } },
  });
  expect(reply.json.result.isError).toBe(true);
  expect(reply.json.result.content[0].text).toContain('Editing is disabled');
});

it('gates packing edits and rejects stale progress updates', async () => {
  const { packingTools } = await import('./packing-tools');
  const read = packingTools.find((t) => t.name === 'list_packing')!;
  const edit = packingTools.find((t) => t.name === 'edit_packing')!;
  let packing: import('@/models/packing').Packing[] = [];
  let revision = 'v';
  const book = {
    ...stub,
    canWrite: () => true,
    packing: {
      read: () => ({ revision, packing, items: [], configurations: [] }),
      newId: () => 'trip',
      async save(_: string, next: typeof packing) {
        packing = next;
        revision += '+';
      },
    },
  };
  const token = async () => ((await read.call({}, book)) as { revision: string }).revision;
  const args = { action: 'trip', name: 'Sea', text: '• Boots', revision: await token() };
  const denied = await rpc({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: { name: 'edit_packing', arguments: args },
  });
  expect(denied.json.result.content[0].text).toContain('Editing is disabled');
  await edit.call(args, book);
  const check = { action: 'check', id: 'trip', index: 0, packed: true, revision: args.revision };
  await expect(edit.call(check, book)).rejects.toThrow('Refresh');
  await edit.call({ ...check, revision: await token() }, book);
  expect(packing[0].lines[0].packed).toBe(true);
});

it('uses the same packing order and linked upgrade as the app and rejects unrelated fields', async () => {
  const {
    packingTools: [read, edit],
  } = await import('./packing-tools');
  const { paste, applyPacking, propose } = await import('@/models/packing');
  const line = { ...paste('Mask', 'Carry-on')[0], packed: true };
  const trip = { id: 'sea', name: 'Sea', template: false, lines: [line] };
  const lists = [{ ...trip, id: 'other' }, trip];
  let stored = lists;
  const book = {
    ...stub,
    packing: {
      read: () => ({
        revision: 'v',
        packing: lists,
        items: [{ id: 'm', name: 'Mask' }],
        configurations: [],
      }),
      newId: () => 'unused',
      async save(_: string, next: typeof lists) {
        stored = next;
      },
    },
  };
  const { revision } = (await read.call({}, book)) as { revision: string };
  const args = { action: 'edit', id: 'sea', gear: ['m'], revision };
  await expect(edit.call({ ...args, index: 0 }, book)).rejects.toThrow('Unexpected');
  await edit.call(args, book);
  const preview = propose(trip.lines, [{ ...paste('Mask')[0], gear: 'm' }]);
  expect(stored).toEqual(
    applyPacking(lists, { kind: 'save', list: { ...trip, lines: preview.lines } }),
  );
  expect(stored[1].lines[0]).toEqual({ ...line, gear: 'm' });
});
