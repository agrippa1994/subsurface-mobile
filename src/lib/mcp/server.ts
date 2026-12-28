// AI-generated (Claude)
// The MCP server the user can switch on in Settings: the http-server module's
// listener, answered by the protocol handler in src/models/mcp over the loaded
// logbook.
//
// Module state rather than React state, because the server outlives every
// screen: it keeps answering while the user browses dives. Settings reads it
// through `useMcpServer`.
//
// It is never started on its own - not at launch, not from a saved preference.
// It is a server without authentication, so it runs only after the user has
// asked for it in this session. iOS suspends the app in the background and
// takes the listening socket with it; the server is then `interrupted` - still
// switched on - and listens again when the app comes back to the foreground.

import { UploadSession, readAttachment, removeAttachment } from './attachments';
import { discard } from '../files';
import { uuid } from 'expo';
import { serialQueue } from '@/lib/serial';

import {
  flush,
  logbookStamp,
  persistTarget,
  sameLogbook,
  subscribeSession,
  unchangedSince,
} from '@/lib/logbook-persist';
import { commitLogbook, refreshLogbook } from '@/lib/logbook-write';
import { createStore, useStore } from '@/lib/store';
import type { LogbookStamp } from '@/models/logbook-stamp';
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { AppState } from 'react-native';

import {
  networkAddresses,
  startServer,
  type HttpRequest,
} from '../../../modules/http-server/src';
import {
  exportDiveCSV,
  getDive,
  getStatistics,
  listDives,
  listDiveSites,
  updateDives,
} from '../../../modules/ssrf-core/src';
import { recordProblem } from '@/lib/diagnostics';
import { equipmentBook, saveEquipment, savePacking } from '@/lib/equipment-book';
import { toNativePath } from '@/lib/native-path';
import { queryClient } from '@/lib/query-client';
import { queryKeys } from '@/lib/query-keys';
import { describeError } from '@/models/errors';
import { labelAddresses, MCP_DEFAULT_PORT } from '@/models/mcp/address';
import { createMcpHandler } from '@/models/mcp/protocol';
import type { McpLogbook } from '@/models/mcp/tools';
import { DEFAULT_SETTINGS, type Settings } from '@/models/settings';
import { ensureLogbookLoaded } from '@/lib/logbook-load';

/**
 * The switch is on in every state but `off`. `error` on `off` is why a start
 * failed; on `interrupted`, why the running listener went away.
 */
export type McpServerState =
  | { status: 'off'; error: string | null }
  | { status: 'starting' }
  | {
      status: 'running';
      uploads: UploadSession;
      edits: boolean;
      port: number;
      stop: () => Promise<void>;
    }
  | { status: 'interrupted'; error: string | null };

const state = createStore<McpServerState>({ status: 'off', error: null });

export const useMcpServer = () => useStore(state);

/** The server while there is one. */
function running() {
  const now = state.get();
  return now.status === 'running' ? now : null;
}

const requests = serialQueue();
let permissionEpoch = 0;
export function setMcpEdits(edits: boolean) {
  const server = running();
  if (!server) return;
  permissionEpoch++;
  server.uploads.dispose();
  setState({ ...server, edits });
}

/** The screens re-read the log after a client changed it. */
function refresh() {
  return refreshLogbook(queryClient);
}

/**
 * The logbook as one request sees it. `admitted` was taken when the request arrived: dive
 * ids are process-local, so a queued edit must never run against a book opened after it
 * was sent - dive 42 exists in both. A request that arrives before the first load belongs
 * to the book that load opens.
 */
function requestBook(epoch: number, admitted: LogbookStamp): McpLogbook {
  // What the client could have read. Edits queued before this one have run by now.
  let seen = logbookStamp();
  const canWrite = () =>
    epoch === permissionEpoch && !!running()?.edits && sameLogbook(admitted);
  function check() {
    if (!canWrite()) {
      throw Error(
        sameLogbook(admitted)
          ? 'MCP edits disabled'
          : 'Another logbook was opened. No dives were edited.',
      );
    }
    if (!unchangedSince(seen)) throw Error('Logbook changed. Refresh and retry.');
  }
  return {
    assertSession() {
      if (!sameLogbook(admitted)) throw Error('Logbook changed. Refresh and retry.');
    },
    canWrite,
    equipment: equipmentBook,
    packing: {
      read: equipmentBook,
      newId: () => uuid.v4(),
      async save(expected, packing) {
        check();
        const book = equipmentBook();
        if (book.revision !== expected) throw Error('Logbook changed. Refresh and retry.');
        await savePacking(book, packing, check);
        await refresh();
      },
    },
    readAttachment,
    async uploadAttachment(args) {
      const server = running();
      if (!server) throw Error('MCP server stopped');
      const result = await server.uploads.append(args, check);
      if ('path' in result) await refresh();
      return result;
    },
    async removeAttachment(id, path) {
      const result = await removeAttachment(id, path, check);
      await refresh();
      return result;
    },
    async saveItem(fields, id) {
      check();
      const book = equipmentBook();
      const old = book.items.find((i) => i.id === id);
      if (id !== undefined && !old) throw Error('Unknown equipment ID');
      const item = { name: '', ...old, ...fields, id: id ?? uuid.v4() };
      if (!item.name.trim()) throw Error('Missing equipment name');
      await saveEquipment(
        book,
        { ...book, items: [...book.items.filter((i) => i.id !== item.id), item] },
        {},
        check,
      );
      await refresh();
      return item;
    },
    async editDives(changes) {
      try {
        const edit = () => {
          check();
          try {
            return changes.length === 0 ? [] : updateDives(changes);
          } catch (error) {
            throw Error(`${describeError(error).message}. No dives were changed.`);
          }
        };
        const dives = await commitLogbook(queryClient, edit, {
          changed: (edited) => edited.length > 0,
        });
        // A client that is told "done" must not be ahead of the file. With nothing left to
        // change, this is the retry that finishes a save which failed.
        await flush().catch((error: unknown) => {
          const ids = dives.map((dive) => dive.id).join(', ');
          const { message } = describeError(error);
          throw Error(
            `Changed dives ${ids} in the app, but saving failed: ${message}. Retry to save.`,
          );
        });
        return dives;
      } finally {
        seen = logbookStamp();
      }
    },
    listDives,
    getDive,
    listDiveSites,
    getStatistics,
    exportDiveCsv(id, options) {
      // The core writes CSV to a path only; the file is read back and dropped.
      const target = new File(Paths.cache, `mcp-dive-${id}-${options.format}.csv`);
      try {
        discard(target);
        exportDiveCSV(id, toNativePath(target.uri), options);
        return target.textSync();
      } finally {
        discard(target);
      }
    },
    gradientFactors() {
      const settings = queryClient.getQueryData<Settings>(queryKeys.settings()) ?? DEFAULT_SETTINGS;
      return { gfLow: settings.gfLow, gfHigh: settings.gfHigh };
    },
  };
}

// Capture permission and logbook before queueing, so neither a later toggle
// nor a later logbook can authorize an old request.
function handler(request: HttpRequest) {
  const epoch = permissionEpoch;
  const admitted = logbookStamp();
  return requests(async () => {
    await ensureLogbookLoaded(queryClient);
    const answer = createMcpHandler(requestBook(epoch, admitted), {
      name: 'subsurface-mobile',
      title: 'Subsurface',
      version: Constants.expoConfig?.version ?? '0.0.0',
    });
    return answer(request);
  });
}

/** Bumped by every start and stop, so a start that was overtaken drops its result. */
let attempt = 0;

function setState(next: McpServerState): void {
  if (next.status !== 'running') {
    permissionEpoch++;
    running()?.uploads.dispose();
  }
  state.set(next);
}

async function listen(): Promise<void> {
  const mine = ++attempt;
  setState({ status: 'starting' });
  const onStop = (error: string | null) => {
    if (mine === attempt) {
      if (error) {
        recordProblem('mcp-server', new Error(error));
      }
      setState({ status: 'interrupted', error });
    }
  };
  try {
    // The fixed port keeps the URL the same between runs; when something else
    // holds it (or a socket of ours not yet released), any port beats none.
    const uploads = new UploadSession();
    const server = await startServer(MCP_DEFAULT_PORT, handler, onStop).catch(() =>
      startServer(0, handler, onStop),
    );
    if (mine !== attempt) {
      await server.stop();
      return;
    }
    setState({ status: 'running', uploads, edits: false, port: server.port, stop: server.stop });
  } catch (error) {
    if (mine === attempt) {
      setState({ status: 'off', error: describeError(error).message });
    }
  }
}

export function startMcpServer(): void {
  const { status } = state.get();
  if (status === 'off' || status === 'interrupted') {
    void listen();
  }
}

export function stopMcpServer(): void {
  attempt++;
  const previous = running();
  setState({ status: 'off', error: null });
  void previous?.stop();
}

// Back in the foreground: the system may have taken the socket while the app
// was suspended.
const lifecycle = AppState.addEventListener('change', (next) => {
  if (next === 'active' && state.get().status === 'interrupted') {
    void listen();
  }
});

// Permission to edit was given for the logbook open at the time. Opening the
// first one is no change of book; replacing or closing it is.
let hadBook = persistTarget() !== null;
const unsubscribeSession = subscribeSession(() => {
  const replaced = hadBook;
  hadBook = persistTarget() !== null;
  if (replaced && running()?.edits) setMcpEdits(false);
});

/** The addresses this device can be reached at now, Wi-Fi first. */
export const serverAddresses = () => labelAddresses(networkAddresses());

// A hot replacement resets the Settings switch. Revoke writes and remove
// the previous listener before another instance can take ownership.
if (typeof __DEV__ !== 'undefined' && __DEV__) {
  const hot = (module as { hot?: { dispose(callback: () => void): void } }).hot;
  hot?.dispose(() => {
    lifecycle.remove();
    unsubscribeSession();
    stopMcpServer();
  });
}
