// AI-generated (Claude)
// The C++ and the TypeScript side of the core API say the same.
//
// Nothing else would notice a field renamed on one side only: the reply is JSON, and a
// field that is not there reads as undefined. Here every method is called for real, and
// its reply held against the type the app gives it (methods.ts, by harness/contract.ts).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { HISTORY_KINDS } from '../src/models';
import { MODULE_ROOT, REPO_ROOT, fixture, tempDir } from './harness/fixtures';
import { readContract } from './harness/contract';
import { SsrfHost } from './harness/ssrf-host';

const contract = readContract();
const answered = new Set<string>();
const problems = new Set<string>();
let host: SsrfHost;

beforeAll(async () => {
  host = new SsrfHost();
  const call = host.call.bind(host);
  host.call = async <T>(method: string, args?: object): Promise<T> => {
    const reply = await call<T>(method, args);
    if (!/^(sim|host)\./.test(method)) {
      answered.add(method);
      contract.check(method, reply).forEach((problem) => problems.add(problem));
    }
    return reply;
  };
  await host.configure();
});

afterAll(() => host.close());

/** What the calls of one test turned up. */
function found(): string[] {
  const list = [...problems];
  problems.clear();
  return list;
}

/** Reads all there is to read about the log that is loaded. */
async function readLog(): Promise<void> {
  // Enough of a large log to have met every kind of dive in it, and quick.
  const dives = (await host.listDives()).filter(
    (_, i, all) => i % Math.ceil(all.length / 40) === 0,
  );
  for (const { id } of dives) {
    const dive = await host.getDive(id);
    for (let dc = 0; dc < dive.dcs.length; dc += 1) {
      await host.getProfile(id, dc);
    }
  }
  await host.listDiveSites();
  await host.listTrips();
  await host.listMergePairs();
  await host.listSampleHashes();
  await host.localPhotoLinks();
  await host.getStatistics();
}

describe('the methods', () => {
  let table: Record<string, string>;
  beforeAll(async () => {
    table = await host.call('host.methods');
  });

  it('are the same in C++ and in TypeScript', () => {
    expect(Object.keys(table).sort()).toEqual(contract.methods);
  });

  // A write is refused while the logbook is replaced, and a read must not be.
  it('go through `call` if they read, and through `write` if they do more', () => {
    const source = readFileSync(join(MODULE_ROOT, 'src/api.ts'), 'utf8');
    const called = [...source.matchAll(/\b(call|write)\(\s*'(\w+)'/g)];
    expect([...new Set(called.map(([, , method]) => method))].sort()).toEqual(contract.methods);
    for (const [, carrier, method] of called) {
      // Saving leaves the log alone, but writes over the file that is being replaced.
      const reads = table[method] === 'reads' && method !== 'saveToXML';
      expect([method, carrier]).toEqual([method, reads ? 'call' : 'write']);
    }
  });
});

describe('the kinds of change', () => {
  // The app has words for each of them (src/models/logbook-history.ts), and for no other.
  it('are the edits, with updateDives by what it came to or was called', async () => {
    const table: Record<string, string> = await host.call('host.methods');
    const edits = Object.keys(table).filter((method) => table[method] === 'edits');
    const updates = ['updateDive', 'bulkEdit', 'linkDiveMedia', 'ssiSyncTag'];
    const kinds = edits.flatMap((method) => (method === 'updateDives' ? updates : [method]));
    expect([...HISTORY_KINDS].sort()).toEqual(kinds.sort());
  });
});

describe('the check itself', () => {
  it('sees a field too few, one too many, and one of another type', () => {
    expect(contract.check('saveToXML', { path: 'a', dives: 1 })).toEqual([]);
    expect(contract.check('saveToXML', { path: 'a' })).toEqual(['saveToXML.dives is missing']);
    expect(contract.check('saveToXML', { path: 'a', dives: 1, extra: 1 })).toEqual([
      'saveToXML.extra is in no type',
    ]);
    expect(contract.check('saveToXML', { path: 1, dives: null })).toHaveLength(2);
    expect(contract.check('clear', { extra: 1 })).toEqual(['clear.extra is in no type']);
    expect(contract.check('defaultCylinder', null)).toEqual([]);
    expect(contract.check('upsertDiveSite', {})).toEqual(['upsertDiveSite.uuid is missing']);
    expect(contract.check('listTrips', [{}])).toContain('listTrips[].id is missing');
  });
});

describe('the replies have the fields of their types', () => {
  it('reading a large log', async () => {
    await host.loadFromXML(join(REPO_ROOT, 'subsurface.xml'));
    await readLog();
    expect(found()).toEqual([]);
  });

  it.each([
    'Liberty_CCR_header_v1_00000011.dlf.xml',
    'test-uddf-ccr-3.2.uddf',
    'TestDiveDM5.db',
    'merged-tank-sensors.xml',
    'test40.xml',
  ])('reading %s', async (name) => {
    await host.clear();
    await host.importFile(fixture(name));
    expect((await host.listDives()).length).toBeGreaterThan(0);
    await readLog();
    expect(found()).toEqual([]);
  });

  it('importing, exporting and replacing', async () => {
    const dir = tempDir('ssrf-contract-');
    await host.clear();
    await host.importFile(fixture('TestDiveDM4.db'));
    const [dive] = await host.listDives();
    await host.saveToXML(join(dir, 'log.ssrf'));
    for (const format of ['details', 'summary', 'profile'] as const) {
      await host.exportDiveCSV(dive.id, join(dir, `${format}.csv`), { format });
    }
    await host.exportSharedDive(dive.id, join(dir, 'dive.ssrf'));
    expect(await host.readSharedDive(join(dir, 'log.ssrf'))).toBeNull();
    expect((await host.readSharedDive(join(dir, 'dive.ssrf')))?.overlaps).not.toEqual([]);
    await host.previewSharedDive(join(dir, 'dive.ssrf'), { notes: 'one' });
    await host.addSharedDive(join(dir, 'dive.ssrf'), {});
    await host.replaceLogbook(join(dir, 'log.ssrf'), join(dir, 'copy.ssrf'), true);
    expect(found()).toEqual([]);
  });

  it('charting every variable against every other', async () => {
    await host.loadFromXML(join(REPO_ROOT, 'subsurface.xml'));
    const { options } = await host.statsChart();
    for (const { name: var1 } of options.var1) {
      const first = await host.statsChart({ config: { var1 } });
      for (const { name: var2 } of first.options.var2) {
        const { config, options: choices } = await host.statsChart({ config: { var1, var2 } });
        for (const { type, subtype } of choices.charts) {
          await host.statsChart({ config, change: { kind: 'chart', value: { type, subtype } } });
        }
      }
    }
    expect(found()).toEqual([]);
  });

  it('planning', async () => {
    const plan = {
      cylinders: [
        { sizeMl: 24000, pressureMbar: 232000, o2Permille: 210 },
        { sizeMl: 11100, pressureMbar: 200000, o2Permille: 500 },
      ],
      segments: [
        { depthMm: 45000, durationSec: 180, cylinder: 0 },
        { depthMm: 45000, durationSec: 1500, cylinder: 0 },
      ],
    };
    expect((await host.planDive(plan)).dive).not.toBeNull();
    // Beyond the no-decompression limit: a plan that is refused.
    await host.planDive({ ...plan, decoMode: 1 });
    const { id } = await host.savePlan(plan);
    await host.getDive(id);
    await host.surfaceGf({ id, gfLow: 30, gfHigh: 75 });
    await host.nitroxPlan({ depthMm: 30000, o2Permille: 320 });
    await host.nitroxPlan({ depthMm: 3000, o2Permille: 320 });
    await host.gasInfo({ o2Permille: 320 });
    await host.gasInfo({ o2Permille: 210, hePermille: 350, bestMix: { depthMm: 60000 } });
    await host.plannerOptions();
    await host.plannerSurface({ altitudeMm: 1_000_000 });
    await host.plannerSurface({ surfacePressureMbar: 900 });
    await host.defaultCylinder();
    await host.configurePreferences({ defaultCylinder: 'AL80' });
    expect(await host.defaultCylinder()).not.toBeNull();
    await host.configurePreferences({ defaultCylinder: '' });
    expect(found()).toEqual([]);
  });

  it('editing, and undoing it', async () => {
    await host.clear();
    await host.primeHistory();
    const start = 1_700_000_000;
    const dive = { durationSec: 1800, maxDepthMm: 18000 };
    await host.previewNewDive({ when: start, ...dive });
    const first = await host.addDive({ when: start, ...dive });
    const second = await host.addDive({ when: start + 3600, ...dive });
    const third = await host.addDive({ when: start + 90_000, ...dive });

    const siteUuid = await host.upsertDiveSite({ name: 'Reef', latUdeg: 1_000_000, lonUdeg: 2 });
    await host.updateDive(first.id, { siteUuid, notes: 'one' });
    await host.updateDives([{ id: second.id, patch: { rating: 3 } }]);
    await host.previewDive(first.id, { notes: 'two' });
    const [before] = await host.listDives();
    const media = { add: [{ filename: 'ssrf-photos://v1/local/a', offsetSec: 1 }] };
    await host.updateDives([{ id: before.id, before, patch: { tags: ['reef'], media } }], {
      exclusive: true,
      historyKind: 'bulkEdit',
    });
    const links = await host.localPhotoLinks();
    await host.promotePhotoLinks(
      Object.fromEntries(links.map((link) => [link, 'ssrf-photos://v1/cloud/a'])),
    );

    const trip = await host.createTrip([first.id]);
    await host.addDivesToTrip([second.id, third.id], trip.id);
    await host.updateTrip(trip.id, { notes: 'a trip' });
    await host.removeDivesFromTrip([third.id]);
    await readLog();
    await host.ungroupDives();
    await host.deleteDiveSite(siteUuid);
    await host.makeFirstDiveComputer(first.id, 0);
    await host.previewMerge([first.id, second.id]);
    await host.mergeDives([first.id, second.id]);
    await host.deleteDive(third.id);

    let { undoDepth } = await host.getHistoryState();
    expect(undoDepth).toBeGreaterThan(5);
    for (; undoDepth > 0; undoDepth -= 1) {
      await host.undo();
    }
    await host.redo();
    await readLog();
    await host.clearHistory();
    expect(found()).toEqual([]);
  });

  it('downloading from a dive computer', async () => {
    await host.configureDownloads(tempDir('ssrf-dc-'));
    await host.call('sim.configure', { dives: [{ day: 1, depthM: 18, minutes: 40 }] });
    await host.dcListComputers();
    await host.bleScanStart(['sim-bonded']);
    await expect.poll(async () => (await host.bleScanStatus()).devices.length).toBeGreaterThan(0);
    await host.bleScanStop();

    const start = async () => {
      await host.dcDownloadStart({
        vendor: 'Deep Six',
        product: 'Excursion',
        address: 'sim-excursion',
        btName: 'EXCURSION',
        force: true,
      });
    };
    const ended = async () => (await host.dcDownloadStatus()).state !== 'running';
    await start();
    await expect.poll(ended, { timeout: 20_000 }).toBe(true);
    await host.dcDownloadAccept([0]);
    await start();
    await host.dcDownloadCancel();
    await expect.poll(ended, { timeout: 20_000 }).toBe(true);
    await host.dcDownloadDiscard();
    await readLog();
    expect(found()).toEqual([]);
  });

  // Last, since it is about what the tests above have called.
  it('for every method there is', () => {
    expect([...answered].sort()).toEqual(contract.methods);
  });
});
