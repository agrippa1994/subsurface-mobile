// AI-generated (Claude)
// How calls travel between the app and the core (modules/ssrf-core/src/index.ts).
// The core is a stub here: what the methods do is tested against the real one.

import { beforeEach, describe, expect, it, vi } from 'vitest';

type Reply = { ok: boolean; result?: unknown; error?: string; history?: { revision: number } };

const core = vi.hoisted(() => ({
  call: vi.fn<(method: string, args: string) => string>(),
  callAsync: vi.fn<(method: string, args: string) => Promise<string>>(),
}));
vi.mock('../modules/ssrf-core/src/SsrfCoreModule', () => ({ default: {} }));
vi.mock('../modules/ssrf-core/src/native', () => ({}));
vi.mock('../modules/ssrf-core/src/core/api/api', () => core);

const {
  background,
  getHistoryState,
  listDives,
  subscribeHistory,
  updateDive,
  withLogbookReplacement,
} = await import('../modules/ssrf-core/src');

/** Background calls that have started, each to be answered by the test. */
let started: { method: string; answer: (reply: Reply) => void }[] = [];
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  started = [];
  core.call
    .mockReset()
    .mockImplementation((method) =>
      JSON.stringify({ ok: true, result: method === 'updateDives' ? [] : { revision: 1 } }),
    );
  core.callAsync.mockReset().mockImplementation(
    (method) =>
      new Promise((resolve) => {
        started.push({ method, answer: (reply) => resolve(JSON.stringify(reply)) });
      }),
  );
});

describe('background calls', () => {
  it('run one after the other, in the order asked for', async () => {
    const load = background.loadFromXML('/a');
    const undo = background.undo();
    await settle();
    expect(started.map(({ method }) => method)).toEqual(['loadFromXML']);
    started[0].answer({ ok: true, result: { dives: 1, sites: 0, trips: 0 } });
    await expect(load).resolves.toEqual({ dives: 1, sites: 0, trips: 0 });
    await settle();
    expect(started.map(({ method }) => method)).toEqual(['loadFromXML', 'undo']);
    started[1].answer({ ok: true, result: {} });
    await undo;
  });

  it('fail as the others do, without holding up the next', async () => {
    const undo = background.undo();
    const redo = background.redo();
    await settle();
    started[0].answer({ ok: false, error: 'there is nothing to undo' });
    await expect(undo).rejects.toThrow('there is nothing to undo');
    await settle();
    started[1].answer({ ok: true, result: { idsKept: true } });
    await expect(redo).resolves.toEqual({ idsKept: true });
  });

  it('do not bring back an older state of the history', async () => {
    const seen: number[] = [];
    const unsubscribe = subscribeHistory(({ revision }) => seen.push(revision));
    const undo = background.undo();
    await settle();
    // An edit that ran after the undo, but whose reply is read before it.
    core.call.mockReturnValue(
      JSON.stringify({ ok: true, result: [], history: { revision: 102 } }),
    );
    updateDive(1, { notes: 'later' });
    started[0].answer({ ok: true, result: {}, history: { revision: 101 } });
    await undo;
    unsubscribe();
    expect(seen).toEqual([102]);
  });
});

describe('while the logbook is replaced', () => {
  it.each([true, false])('refuses writes and answers reads, failure = %s', async (fail) => {
    const refused = async () => {
      expect(() => updateDive(1, { notes: 'stale' })).toThrow('busy');
      await expect(background.importFile('/other')).rejects.toThrow('busy');
      await expect(background.undo()).rejects.toThrow('busy');
      await expect(withLogbookReplacement('twice', async () => {})).rejects.toThrow('busy');
      expect(getHistoryState().revision).toBe(1);
      expect(() => listDives()).not.toThrow();
    };
    const replaced = withLogbookReplacement('busy', async (install) => {
      const installed = install('/candidate', '/logbook');
      await settle();
      await refused();
      started[0].answer(fail ? { ok: false, error: 'parse failed' } : { ok: true, result: {} });
      await installed;
      await refused();
    });
    if (fail) {
      await expect(replaced).rejects.toThrow('parse failed');
    } else {
      await replaced;
    }
    expect(started.map(({ method }) => method)).toEqual(['replaceLogbook']);
    expect(() => updateDive(1, { notes: 'fresh' })).not.toThrow();
  });
});
