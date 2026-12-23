// AI-generated (Claude)
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { fixture, tempDir } from '../harness/fixtures';
import { SsrfHost } from '../harness/ssrf-host';

const manual = { when: 1772359200, durationSec: 2700, maxDepthMm: 24000 };
// The profile spans 176 intervals between 177 samples taken 20 seconds apart.
const profileSeconds = 176 * 20;
const computer = fixture('Dive_2013-02-02-1614.xml');
let host: SsrfHost;
let directory: string;
let path: string;

beforeEach(async () => {
  directory = tempDir('logbook-e2e-');
  path = join(directory, 'logbook.ssrf');
  host = new SsrfHost();
  await host.configure();
});

afterEach(async () => {
  await host.close();
  rmSync(directory, { recursive: true, force: true });
});

// A fresh process prevents cached data or undo history masking a failed write.
async function reopen() {
  await host.close();
  host = new SsrfHost();
  await host.configure();
  await host.loadFromXML(path);
  return host.listDives();
}

it('keeps personal edits and computer samples through a repeated import after restart', async () => {
  const dive = await host.addDive(manual);
  await host.updateDive(dive.id, { buddy: 'Alex', notes: 'Reef & wreck', rating: 4 });
  await host.importFile(computer);
  await host.saveToXML(path);
  expect(await reopen()).toHaveLength(2);

  expect(await host.importFile(computer)).toMatchObject({ added: 0, merged: 1, failed: 0 });
  await host.saveToXML(path);
  const dives = await reopen();
  expect(dives).toHaveLength(2);
  const logged = dives.find((item) => item.when === manual.when)!;
  expect(await host.getDive(logged.id)).toMatchObject({
    ...manual, buddy: 'Alex', notes: 'Reef & wreck', rating: 4,
  });
  const imported = dives.find((item) => item.when !== manual.when)!;
  expect(imported.durationSec).toBe(profileSeconds);
  expect((await host.getDive(imported.id)).dcs[0].sampleCount).toBe(177);
  expect((await host.getProfile(imported.id)).entry.some((point) => point.depthMm > 22000)).toBe(true);
  expect((await host.getStatistics()).total).toMatchObject({
    selectionSize: 2, totalTimeSec: manual.durationSec + profileSeconds,
  });
});

it('restores a deleted dive with undo and persists a subsequent deletion without losing its neighbour', async () => {
  await host.importFile(computer);
  const dive = await host.addDive(manual);
  await host.deleteDive(dive.id);
  expect(await host.listDives()).toHaveLength(1);
  await host.undo();
  await host.saveToXML(path);
  const restored = await reopen();
  expect(restored).toHaveLength(2);
  const target = restored.find((item) => item.when === manual.when)!;
  expect(target).toMatchObject(manual);
  await host.deleteDive(target.id);
  await host.saveToXML(path);
  const remaining = await reopen();
  expect(remaining).toHaveLength(1);
  expect(remaining[0].when).toBe(Date.UTC(2013, 1, 2, 16, 14, 8) / 1000);
  expect((await host.getStatistics()).total.selectionSize).toBe(1);
});
