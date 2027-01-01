// AI-generated (Claude)
// What the TypeScript core adds to the API: work in the background, in steps, with other calls
// in between, and a history that holds the edits to what they say of themselves. What the
// methods do is in tests/*.test.ts, which run on this core too (tests/harness/ssrf-host.ts).

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DiveSummary, HistoryState, LoadResult } from '../../src/models';
import { fixture, tempDir } from '../harness/fixtures';
import { writeLargeLog } from '../harness/large-log';
import { SsrfHost } from '../harness/ssrf-host';

const DIVES = 200;
const LOG = fixture('abitofeverything.ssrf');
const dir = tempDir('ssrf-api-');
const large = writeLargeLog(DIVES, { dir });

let host: SsrfHost;
beforeEach(async () => {
  host = new SsrfHost();
  await host.loadFromXML(LOG);
});
afterEach(() => host.close());

/** Runs `between` again and again until the background call is done, and says how often. */
async function during<T>(work: Promise<T>, between: () => Promise<unknown>): Promise<number> {
  let done = false;
  const finished = work.then(
    () => (done = true),
    () => (done = true),
  );
  let count = 0;
  while (!done) {
    await between();
    if (!done) count += 1;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  await finished;
  return count;
}

describe('a call in the background', () => {
  it('lets others read the log as it was, and then replaces it', async () => {
    const before = await host.listDives();
    const load = host.callAsync<LoadResult>('loadFromXML', { path: large });
    const reads = await during(load, async () => {
      const dives = await host.listDives();
      if (dives.length !== DIVES) expect(dives).toEqual(before);
    });
    expect(reads).toBeGreaterThan(3);
    expect((await load).dives).toBe(DIVES);
    expect(await host.listDives()).toHaveLength(DIVES);
  });

  it('gives the same log as a call that answers at once', async () => {
    await host.callAsync('loadFromXML', { path: large });
    await host.saveToXML(join(dir, 'background.ssrf'));
    await host.loadFromXML(large);
    await host.saveToXML(join(dir, 'at-once.ssrf'));
    expect(readFileSync(join(dir, 'background.ssrf'), 'utf8')).toBe(
      readFileSync(join(dir, 'at-once.ssrf'), 'utf8'),
    );
  });

  it('is finished first by a call that changes the log', async () => {
    const [dive] = await host.listDives();
    const load = host.callAsync<LoadResult>('loadFromXML', { path: large });
    // As if it had come after the load: the dive is no longer there.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(host.updateDive(dive.id, { notes: 'late' })).rejects.toThrow('no dive with id');
    expect(await host.listDives()).toHaveLength(DIVES);
    await expect(load).resolves.toMatchObject({ dives: DIVES });
  });

  it('is finished first by a save, which has the new log', async () => {
    const load = host.callAsync('loadFromXML', { path: large });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect((await host.saveToXML(join(dir, 'saved.ssrf'))).dives).toBe(DIVES);
    await load;
  });

  it('comes after those asked for before', async () => {
    const replies = await Promise.all([
      host.callAsync<LoadResult>('loadFromXML', { path: large }),
      host.callAsync<DiveSummary[]>('listDives'),
      host.callAsync<LoadResult>('loadFromXML', { path: LOG }),
      host.callAsync('noSuchMethod').catch((error: Error) => error.message),
      host.callAsync<DiveSummary[]>('listDives'),
    ]);
    expect(replies[1]).toHaveLength(DIVES);
    expect(replies[3]).toBe("unknown method 'noSuchMethod'");
    expect(replies[4]).toHaveLength(replies[2].dives);
  });

  it('keeps what it has to say apart from the calls in between', async () => {
    const broken = join(dir, 'broken.ssrf');
    writeFileSync(broken, readFileSync(large, 'utf8').replace('</divelog>', ''));
    const load = host.callAsync('loadFromXML', { path: broken });
    await during(load, async () => {
      const error = await host.call('getDive', { id: 1 }).catch((e: unknown) => e);
      expect(error).toMatchObject({ coreErrors: [] });
    });
    await expect(load).rejects.toMatchObject({
      message: `failed to parse ${broken}`,
      coreErrors: [`Failed to parse '${broken}'`],
    });
  });

  it('may be an import, which is one step back', async () => {
    const before = await host.listDives();
    const counts = await host.callAsync<{ added: number }>('importFile', { path: large });
    expect(counts.added).toBe(DIVES);
    await host.callAsync('undo');
    expect(await host.listDives()).toEqual(before);
    await host.callAsync('redo');
    expect(await host.listDives()).toHaveLength(before.length + DIVES);
  });

  it('may prepare the history while others read', async () => {
    await host.loadFromXML(large);
    const prime = host.callAsync('primeHistory');
    expect(await during(prime, () => host.listDives())).toBeGreaterThan(0);
    expect((await host.getHistoryState()).bytes).toBeGreaterThan(0);
  });
});

describe('a load that fails', () => {
  const edit = async (): Promise<HistoryState> => {
    const [dive] = await host.listDives();
    await host.updateDive(dive.id, { notes: 'keep' });
    return host.getHistoryState();
  };
  const bad = join(dir, 'bad.ssrf');
  writeFileSync(bad, readFileSync(large, 'utf8').replace('</divelog>', ''));

  it('leaves the logbook empty if it was to open another', async () => {
    await edit();
    await expect(host.callAsync('loadFromXML', { path: bad })).rejects.toThrow('failed to parse');
    expect(await host.listDives()).toEqual([]);
    expect(await host.getHistoryState()).toMatchObject({ canUndo: false, lastAction: 'clear' });
  });

  it('leaves everything as it was if it was to replace this one', async () => {
    const history = await edit();
    const before = await host.listDives();
    const path = join(dir, 'kept.ssrf');
    await expect(host.callAsync('replaceLogbook', { source: bad, path })).rejects.toThrow();
    const nowhere = join(dir, 'missing', 'kept.ssrf');
    await expect(
      host.callAsync('replaceLogbook', { source: large, path: nowhere }),
    ).rejects.toThrow();
    expect(await host.listDives()).toEqual(before);
    expect(await host.getHistoryState()).toEqual(history);
    await host.undo();
  });
});

describe('the envelope', () => {
  it('refuses what is not an object of arguments', async () => {
    await expect(host.call('listDives', [])).rejects.toThrow('arguments must be a JSON object');
  });

  it('has the history only if the call changed it', async () => {
    const [dive] = await host.listDives();
    expect(await host.raw('listDives', {})).not.toHaveProperty('history');
    const rows = [{ id: dive.id, patch: { notes: 'new' } }];
    expect(await host.raw('updateDives', { rows })).toMatchObject({
      ok: true,
      history: { undoDepth: 1, lastAction: 'change' },
    });
    expect(await host.raw('updateDives', { rows })).not.toHaveProperty('history');
  });
});

describe('the history', () => {
  it('takes an edit that fails half way back whole', async () => {
    const before = await host.listDives();
    await expect(
      host.edit((log, step) => {
        step.changes(log.dives[0]);
        log.dives[0].notes = 'half';
        throw new Error('half way');
      }),
    ).rejects.toThrow('half way');
    expect((await host.getDive(before[0].id)).notes).toBe('half');
    await host.undo();
    expect((await host.getDive(before[0].id)).notes).not.toBe('half');
    expect(await host.listDives()).toEqual(before);
  });

  it('catches an edit that changes a dive without saying so', async () => {
    await expect(
      host.edit((log, step) => {
        step.changes(log.dives[0]);
        log.dives[0].notes = 'said';
        log.dives[1].notes = 'not said';
      }),
    ).rejects.toThrow('changed what it did not say');
  });

  it('holds only the dives that differ', async () => {
    await host.loadFromXML(large);
    await host.primeHistory();
    const { bytes } = await host.getHistoryState();
    const [dive] = await host.listDives();
    for (let i = 0; i < 20; i += 1) await host.updateDive(dive.id, { notes: `note ${i}` });
    expect((await host.getHistoryState()).bytes).toBeLessThan(bytes * 1.5);
  });
});
