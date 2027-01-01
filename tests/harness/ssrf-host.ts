// AI-generated (Claude)
// The core in TypeScript (modules/ssrf-core/src/core) as the tests of the API drive it: the
// functions the app calls (modules/ssrf-core/src/api.ts), with arguments and replies going
// through JSON as they do in the app.
//
// The core keeps the logbook in module variables, one per process in the app. Each TsCore here
// gets modules of its own, so that a test can have two logbooks.

import { writeFileSync } from 'node:fs';
import { vi } from 'vitest';

import { createCore, type AsyncCore, type Carrier } from '../../modules/ssrf-core/src/api';
import type { EditStep } from '../../modules/ssrf-core/src/core/api/edit-step';
import type { DiveLog } from '../../modules/ssrf-core/src/core/model';
import { SsrfCoreError } from '../../src/models';
import { DcHost } from './dc-host';
import { nodeFiles } from './node-files';

type Envelope<T> =
  { ok: true; result: T; errors?: string[] } | { ok: false; error: string; errors?: string[] };

async function loadModules() {
  vi.resetModules();
  const [host, steps, api, download, history, table, model, selection, save, dom, xslt] =
    await Promise.all([
      import('../../modules/ssrf-core/src/core/host'),
      import('../../modules/ssrf-core/src/core/steps'),
      import('../../modules/ssrf-core/src/core/api/api'),
      import('../../modules/ssrf-core/src/core/api/download'),
      import('../../modules/ssrf-core/src/core/api/history'),
      import('../../modules/ssrf-core/src/core/api/methods-table'),
      import('../../modules/ssrf-core/src/core/model'),
      import('../../modules/ssrf-core/src/core/selection'),
      import('../../modules/ssrf-core/src/core/save-xml'),
      import('../../modules/ssrf-core/src/core/xml/dom'),
      import('../../modules/ssrf-core/src/core/xml/xslt'),
    ]);
  host.setCoreFiles(nodeFiles);
  history.verifyHistory(true);
  return { steps, api, download, history, table, model, selection, save, dom, xslt };
}
type Modules = Awaited<ReturnType<typeof loadModules>>;

// One after the other, or two would share what they load.
let loading: Promise<unknown> = Promise.resolve();

function load(): Promise<Modules> {
  const modules = loading.then(loadModules);
  loading = modules.catch(() => undefined);
  return modules;
}

// The functions are put on in the constructor, from the one place they are written.
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface SsrfHost extends AsyncCore {}
/** A core of its own, with a logbook of its own. */
export class SsrfHost {
  private readonly modules = load();
  /** The dive computer, once a test asks for one. */
  private dc: DcHost | undefined;
  private closed: Promise<void> | undefined;

  constructor() {
    const carry = async (method: string, args: object = {}, read?: (reply: never) => unknown) => {
      const reply = await this.call<never>(method, args);
      return read ? read(reply) : reply;
    };
    Object.assign(this, createCore(carry as unknown as Carrier));
  }

  /** Runs one API method. Throws SsrfCoreError when the core reports failure. */
  async call<T>(method: string, args: object = {}): Promise<T> {
    return this.open<T>(await this.reply(method, JSON.stringify(args)));
  }

  /** The same through `callAsync`, which takes its time. */
  async callAsync<T>(method: string, args: object = {}): Promise<T> {
    const { api } = await this.modules;
    return this.open<T>(await api.callAsync(method, JSON.stringify(args)));
  }

  /** The whole envelope of a call. */
  async raw(method: string, args: object): Promise<object> {
    return JSON.parse(await this.reply(method, JSON.stringify(args))) as object;
  }

  /** Has the history record an edit of the test's own. */
  async edit(edit: (log: DiveLog, step: EditStep) => void): Promise<void> {
    const { history, model, steps } = await this.modules;
    const run = (_args: object, step: EditStep) => edit(model.state.log, step);
    steps.runSteps(history.historyRun({ name: 'updateDives', effect: 'edits', edit: run }, {}));
  }

  private open<T>(json: string): T {
    const reply = JSON.parse(json) as Envelope<T>;
    if (!reply.ok) throw new SsrfCoreError(reply.error, reply.errors ?? []);
    return reply.result;
  }

  private async reply(method: string, argsJson: string): Promise<string> {
    const modules = await this.modules;
    if (/^(sim\.|host\.detect|dc|ble)/.test(method) && !this.dc) {
      this.dc = new DcHost();
      modules.download.setDcDriver(this.dc);
    }
    if (method.startsWith('sim.') || method === 'host.detect') {
      return dcCall(this.dc!, method.replace('host.', ''), JSON.parse(argsJson));
    }
    if (method.startsWith('host.')) {
      return JSON.stringify(hostCall(modules, method, JSON.parse(argsJson)));
    }
    return modules.api.call(method, argsJson);
  }

  /** What the native side of the download wrote to stderr. */
  get diagnostics(): string {
    return this.dc?.diagnostics ?? '';
  }

  close(): Promise<void> {
    this.closed ??= this.modules.then(() => this.dc?.close());
    return this.closed;
  }
}

function dcCall(dc: DcHost, method: string, args: object): string {
  try {
    return JSON.stringify({ ok: true, result: dc.call(method, args) });
  } catch (error) {
    return JSON.stringify({ ok: false, error: (error as Error).message });
  }
}

/** What the tests ask that the app has no use for: and how they look behind the API. */
function hostCall(core: Modules, method: string, args: Record<string, unknown>): object {
  const ok = (result: unknown) => ({ ok: true, result });
  switch (method) {
    case 'host.selection': {
      const [selected] = core.selection.getDiveSelection();
      return ok({ count: core.selection.selection.amountSelected, id: selected?.id ?? -1 });
    }
    case 'host.methods':
      return ok(
        Object.fromEntries([...core.table.methods].map(([name, { effect }]) => [name, effect])),
      );
    case 'host.desktopCsv': {
      // The CSV of one dive as upstream writes it, in one unit system for all.
      const { log } = core.model.state;
      for (const dive of log.dives) dive.selected = dive.id === args.id;
      const document = core.dom.readDocument(core.save.saveDivesBuffer(log, true, false).join(''));
      const params = { units: String(args.units) };
      const text = core.xslt.transform(String(args.stylesheet), document!, params) as string;
      writeFileSync(String(args.path), text);
      return ok(null);
    }
    default:
      return { ok: false, error: `unknown method ${method}` };
  }
}
