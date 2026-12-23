// AI-generated (Claude)
// One dive from diver to diver, through the bindings: what the file holds and leaves out,
// and what comes of it in another logbook.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Dive } from '../src/models';
import { gearTag, isGearTag } from '../src/models/gear';
import { SSI_TAG } from '../src/models/ssi/tag';
import { fixture, tempDir } from './harness/fixtures';
import { SsrfHost } from './harness/ssrf-host';

const dir = tempDir('ssrf-shared-dive-');
const GEAR = gearTag('12345678-1234-4123-a123-123456789abc');
const file = join(dir, 'shared.ssrf');

describe('sharing a dive', () => {
  const host = new SsrfHost();
  let original: Dive;

  /** A friend's logbook: three dives, the newest not the one with the highest number. */
  async function friend(when = 1_700_000_000) {
    await host.clear();
    const dive = { durationSec: 1800, maxDepthMm: 18000 };
    await host.addDive({ when, ...dive, number: 7 });
    await host.addDive({ when: when + 90_000, ...dive, number: 41 });
    await host.addDive({ when: when + 180_000, ...dive, number: 12 });
  }

  beforeAll(async () => {
    await host.configure();
    await host.importFile(fixture('TestDiveDM4.db'));
    const [{ id }] = await host.listDives();
    const siteUuid = await host.upsertDiveSite({
      name: "Tom's <Reef>",
      latUdeg: 27_000_000,
      lonUdeg: 34_000_000,
      notes: 'mooring',
    });
    await host.createTrip([id], 'Red Sea');
    original = await host.updateDive(id, {
      siteUuid,
      number: 99,
      tags: ['reef', 'SSI', GEAR],
      notes: 'turtle & ray',
      buddy: 'Alice',
      media: { add: [{ filename: 'ssrf-photos://v1/local/a', offsetSec: 1 }] },
    });
    await host.exportSharedDive(id, file);
  });
  afterAll(async () => {
    await host.close();
    expect(host.diagnostics).not.toMatch(/AddressSanitizer/);
  });

  it('leaves out what is the sender\'s own', () => {
    const xml = readFileSync(file, 'utf8');
    expect(xml).toContain('reef');
    expect(xml).not.toMatch(/gear:|ssi|number='99'|<picture|<trip|Red Sea|fingerprint/i);
  });

  it('leaves the dive in the log as it was', async () => {
    expect(await host.getDive(original.id)).toEqual(original);
  });

  // The rule is in share.cpp, and what the tags are in gear.ts and ssi/tag.ts.
  it('leaves out the tags the app gives a meaning to, and no others', async () => {
    const meant = [SSI_TAG, SSI_TAG.toUpperCase(), GEAR, GEAR.toUpperCase()];
    const plain = ['gear:rental', 'ssi course', 'wreck'];
    expect(meant.slice(2).every(isGearTag)).toBe(true);
    expect(plain.some(isGearTag)).toBe(false);
    await host.updateDive(original.id, { tags: [...meant, ...plain] });
    const tagged = join(dir, 'tagged.ssrf');
    await host.exportSharedDive(original.id, tagged);
    expect([...(await host.readSharedDive(tagged))!.dive.tags].sort()).toEqual(plain.sort());
    await host.undo();
  });

  it('is an ordinary logbook to everything else', async () => {
    expect(await host.loadFromXML(file)).toEqual({ dives: 1, sites: 1, trips: 0 });
  });

  it('comes with the next number, the site and the samples', async () => {
    await friend();
    const { dive, overlaps } = (await host.readSharedDive(file))!;
    expect(overlaps).toEqual([]);
    expect(dive).toMatchObject({
      number: 42,
      tags: ['reef'],
      notes: 'turtle & ray',
      buddy: 'Alice',
      siteName: "Tom's <Reef>",
      when: original.when,
      maxDepthMm: original.maxDepthMm,
    });
    expect(dive.dcs[0].sampleCount).toBe(original.dcs[0].sampleCount);
    expect(await host.listDives()).toHaveLength(3);
    expect(await host.listDiveSites()).toHaveLength(0);

    const added = await host.addSharedDive(file, { notes: 'mine', rating: 4 });
    expect(added).toMatchObject({ number: 42, notes: 'mine', rating: 4, tags: ['reef'] });
    expect((await host.listDives()).map(({ number }) => number).sort()).toEqual([12, 41, 42, 7]);
    expect(await host.listDiveSites()).toMatchObject([
      { name: "Tom's <Reef>", notes: 'mooring', latUdeg: 27_000_000, diveCount: 1 },
    ]);

    // One step: the site goes with the dive.
    await host.undo();
    expect(await host.listDives()).toHaveLength(3);
    expect(await host.listDiveSites()).toHaveLength(0);
    await host.redo();
    expect((await host.getDive(added.id)).notes).toBe('mine');
  });

  it('uses the site the log has, and tells apart one of the same name elsewhere', async () => {
    await friend();
    const here = { latUdeg: 27_001_000, lonUdeg: 34_000_000 };
    const known = await host.upsertDiveSite({ name: "tom's <reef>", ...here });
    expect((await host.readSharedDive(file))!.dive).toMatchObject({
      siteUuid: known,
      siteName: "tom's <reef>",
    });
    expect((await host.addSharedDive(file, {})).siteUuid).toBe(known);
    expect(await host.listDiveSites()).toHaveLength(1);

    await friend();
    const far = await host.upsertDiveSite({ name: "Tom's <Reef>", latUdeg: 1, lonUdeg: 1 });
    const { dive } = (await host.readSharedDive(file))!;
    expect(dive.siteUuid).not.toBe(far);
    expect((await host.addSharedDive(file, {})).siteUuid).toBe(dive.siteUuid);
    expect(await host.listDiveSites()).toHaveLength(2);
  });

  it('goes to another site, or none, if the diver says so', async () => {
    await friend();
    const other = await host.upsertDiveSite({ name: 'Wall' });
    expect((await host.addSharedDive(file, { siteUuid: other })).siteName).toBe('Wall');
    expect((await host.addSharedDive(file, { siteUuid: 0 })).siteUuid).toBe(0);
    expect(await host.listDiveSites()).toHaveLength(1);
  });

  it('is added beside a dive at the same time, which it names', async () => {
    await friend(original.when + 60);
    const { overlaps } = (await host.readSharedDive(file))!;
    expect(overlaps.map(({ number }) => number)).toEqual([7]);
    await host.addSharedDive(file, {});
    expect(await host.listDives()).toHaveLength(4);
  });

  it('adds nothing if the change is refused', async () => {
    await friend();
    await expect(host.addSharedDive(file, { siteUuid: 5 })).rejects.toThrow('no dive site');
    await expect(host.addSharedDive(file, { rating: 9 })).rejects.toThrow('rating');
    expect(await host.listDives()).toHaveLength(3);
  });

  it('previews the consumption', async () => {
    await friend();
    const { dive } = (await host.readSharedDive(file))!;
    const cylinders = dive.cylinders.map((_, sourceIndex) => ({
      sourceIndex,
      sizeMl: 12000,
      startMbar: 200_000,
      endMbar: 50_000,
    }));
    const preview = await host.previewSharedDive(file, { cylinders });
    expect(preview.sac).toBeGreaterThan(0);
    expect((await host.addSharedDive(file, { cylinders })).sac).toBe(preview.sac);
  });

  it('is told from every other file', async () => {
    const log = join(dir, 'log.ssrf');
    await host.saveToXML(log);
    expect(await host.readSharedDive(log)).toBeNull();
    expect(await host.readSharedDive(fixture('TestDiveDM4.db'))).toBeNull();
    const broken = join(dir, 'broken.ssrf');
    writeFileSync(broken, "<divelog program='subsurface' version='3' shared='dive'><dives/></divelog>");
    await expect(host.readSharedDive(broken)).rejects.toThrow('not one dive');
  });
});
