// AI-generated (Claude)
// listSampleHashes, on which the Apple Health sync relies to leave profiles alone: the
// same hash has to mean the same series, whatever else about the dive changed.

import { readdirSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';

import type { DivePatch } from '../src/models';
import { healthSamples, seriesFingerprint } from '../src/models/health-sync';
import { DIVES_DIR, fixture } from './harness/fixtures';
import { SsrfHost } from './harness/ssrf-host';

const host = new SsrfHost();
beforeAll(() => host.configure());
afterAll(() => host.close());

/** Per dive, by id: the hash, and the series it stands for. */
async function read() {
  const hashes = new Map((await host.listSampleHashes()).map(({ id, hash }) => [id, hash]));
  const out = new Map<number, { source: string; series: string }>();
  for (const dive of await host.listDives()) {
    const samples = healthSamples((await host.getProfile(dive.id)).entry, dive.durationSec);
    const source = `${hashes.get(dive.id)}:${dive.durationSec}`;
    out.set(dive.id, { source, series: seriesFingerprint(samples).hash });
  }
  return out;
}

it('stands for one series in every fixture', async () => {
  const seen = new Map<string, string>();
  for (const name of readdirSync(DIVES_DIR).filter((file) => /\.(ssrf|xml)$/.test(file))) {
    try {
      await host.loadFromXML(fixture(name));
    } catch {
      continue; // Not every fixture is a logbook.
    }
    for (const { source, series } of (await read()).values()) {
      expect(seen.get(source) ?? series, `${name} ${source}`).toBe(series);
      seen.set(source, series);
    }
  }
  expect(seen.size).toBeGreaterThan(50);
});

it('keeps through edits that leave the samples alone, and a reload', async () => {
  await host.loadFromXML(fixture('abitofeverything.ssrf'));
  const before = [...(await read()).values()];
  const patches: DivePatch[] = [
    { notes: 'n', tags: ['x'], rating: 1 },
    { waterTempMkelvin: 290000, airTempMkelvin: 295000 },
    { cylinders: [] },
  ];
  for (const patch of patches) {
    for (const { id } of await host.listDives()) await host.updateDive(id, patch).catch(() => null);
    expect([...(await read()).values()]).toEqual(before);
  }
  await host.loadFromXML(fixture('abitofeverything.ssrf'));
  expect([...(await read()).values()]).toEqual(before);
});

it('changes with the samples', async () => {
  await host.clear();
  const { id } = await host.addDive({ when: 1772359200, durationSec: 2700, maxDepthMm: 24000 });
  const [before] = await host.listSampleHashes();
  await host.updateDive(id, { maxDepthMm: 25000 });
  const [after] = await host.listSampleHashes();
  expect(after.hash).not.toBe(before.hash);
});
