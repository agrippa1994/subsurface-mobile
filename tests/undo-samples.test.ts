// AI-generated (Claude)
// Undo and redo of every kind of change, on every kind of log there is a sample of.
//
// The host build holds each step against a parse of the whole log (verify() and
// verify_swap() in modules/ssrf-core/cpp/bindings/history.cpp), so running them is most of
// the test: a dive that comes back other than it was fails the undo itself.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DIVES_DIR, tempDir } from './harness/fixtures';
import { SsrfHost } from './harness/ssrf-host';

const SAMPLES = readdirSync(DIVES_DIR).filter((name) => /\.(xml|ssrf|db|SDE|uddf)$/.test(name));

describe('undo and redo on sample logs', () => {
  const host = new SsrfHost();
  const path = join(tempDir('ssrf-undo-'), 'saved.ssrf');
  let tried = 0;

  async function saved(): Promise<string> {
    await host.saveToXML(path);
    return readFileSync(path, 'utf8');
  }

  beforeAll(() => host.configure());
  afterAll(async () => {
    await host.close();
    expect(tried).toBeGreaterThan(SAMPLES.length / 2);
  });

  it.each(SAMPLES)('%s', async (name) => {
    await host.clear();
    // Some samples are there to be refused, or are of formats this build leaves out.
    if (!(await host.importFile(join(DIVES_DIR, name)).catch(() => undefined))) return;
    const list = (await host.listDives()).slice(0, 4);
    if (list.length === 0) return;
    tried += 1;
    await host.clearHistory();
    const before = await saved();

    const [first, ...others] = list;
    for (const { id, when } of list) {
      await host.updateDive(id, { notes: 'changed', rating: 2 });
      // Some have dives without a date, which no edit can keep.
      if (when > 86_400) await host.updateDive(id, { when: when + 60 });
    }
    const used = (await host.listDiveSites()).find((site) => site.diveCount > 0);
    if (used) await host.upsertDiveSite({ uuid: used.uuid, notes: 'changed <&> "site"' });
    const siteUuid = await host.upsertDiveSite({ name: 'New', latUdeg: 1_000_000, lonUdeg: 2 });
    await host.updateDive(first.id, { siteUuid });
    const trip = await host.createTrip([first.id], "Trip > 'one'");
    await host.addDivesToTrip(
      [...others, first].map(({ id }) => id),
      trip.id,
    );
    await host.updateTrip(trip.id, { notes: 'changed' });
    await host.removeDivesFromTrip([first.id]);
    if (used) await host.deleteDiveSite(used.uuid);
    await host.ungroupDives();
    await host.deleteDive(first.id);
    const after = await saved();

    const { undoDepth } = await host.getHistoryState();
    for (let i = 0; i < undoDepth; i += 1) {
      expect((await host.undo()).idsKept).toBe(true);
    }
    expect(await saved()).toBe(before);
    for (let i = 0; i < undoDepth; i += 1) {
      expect((await host.redo()).idsKept).toBe(true);
    }
    expect(await saved()).toBe(after);
  });
});
