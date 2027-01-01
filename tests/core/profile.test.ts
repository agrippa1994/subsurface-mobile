// AI-generated (Claude)
// subsurface/tests/testprofile.cpp: the whole profile against the desktop's reference files,
// and the equivalent air depth.
//
// What upstream tests of the profile elsewhere is in other files here (testsurfacegf.cpp), or
// left out because the app has no such thing: testruler.cpp, all of it.

import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { prepareSample } from '../../modules/ssrf-core/src/core/divecomputer';
import { clearDiveFileData, recordDive } from '../../modules/ssrf-core/src/core/divelist';
import { DiveMode, GASMIX_AIR } from '../../modules/ssrf-core/src/core/gas';
import { Cylinder, Dive, state } from '../../modules/ssrf-core/src/core/model';
import { parseXmlBuffer } from '../../modules/ssrf-core/src/core/parse-xml';
import { DecoMode, prefs } from '../../modules/ssrf-core/src/core/prefs';
import { createPlotInfoNew } from '../../modules/ssrf-core/src/core/profile';
import { profiledataCsv } from '../../modules/ssrf-core/src/core/save-profiledata';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';
import { fixture } from '../harness/fixtures';

beforeAll(clearDiveFileData);
afterAll(() => {
  prefs.plannerDecoMode = DecoMode.BUEHLMANN;
});

/** Line by line, so that a difference can be read. */
function expectReference(name: string): void {
  const reference = readFileSync(fixture(name), 'utf8').split('\n');
  const written = profiledataCsv(state.log.dives).split('\n');
  const line = written.findIndex((text, i) => text !== reference[i]);
  expect(written[line]).toEqual(reference[line]);
  expect(written.length).toBe(reference.length);
}

const loadReferenceLog = (): number => {
  const path = fixture('abitofeverything.ssrf');
  return runSteps(parseXmlBuffer(readFileSync(path, 'utf8'), path, state.log));
};

it('testProfileExport', () => {
  prefs.plannerDecoMode = DecoMode.BUEHLMANN;
  expect(loadReferenceLog()).toBe(0);
  expectReference('exportprofilereference.csv');
});

it('testProfileExportVPMB', () => {
  prefs.plannerDecoMode = DecoMode.VPMB;
  // Upstream loads the file into the same log again, and the reference has every dive twice.
  expect(loadReferenceLog()).toBe(0);
  expectReference('exportprofilereferenceVPMB.csv');
});

it.each([
  { name: 'air to 50 m', mix: GASMIX_AIR, depth: 50000, ead: 50000, end: 50000, eadd: 50592 },
  { name: 'air to 55 m', mix: GASMIX_AIR, depth: 55000, ead: 55000, end: 55000, eadd: 55640 },
  // Ambient pressure * 680/791
  { name: 'EAN32', mix: { o2: 320, he: 0 }, depth: 50000, ead: 41576, end: 50000, eadd: 51523 },
  // Ambient pressure * 370/791
  { name: '18/45', mix: { o2: 180, he: 450 }, depth: 50000, ead: 18052, end: 22990, eadd: 27632 },
])('testEquivalentAirDepth: $name', ({ mix, depth, ead, end, eadd }) => {
  clearDiveFileData();
  const d = new Dive();
  d.when = 1000000000;
  const cylinder = new Cylinder();
  cylinder.gasmix = mix;
  d.cylinders.push(cylinder);
  const dc = d.dcs[0];
  Object.assign(dc, {
    model: 'test dc',
    when: d.when,
    surfacePressure: 1013,
    divemode: DiveMode.OC,
    duration: 120,
  });
  for (let i = 0; i < 3; i += 1) {
    const at = prepareSample(dc);
    dc.samples.time.set(at, i * 60);
    dc.samples.depth.set(at, i === 2 ? 0 : depth);
  }
  recordDive(state.log.dives, d);

  const [recorded] = state.log.dives;
  const pi = createPlotInfoNew(recorded, recorded.dcs[0], null);
  const i = pi.sec.indexOf(60, 1);
  expect(i).toBeGreaterThan(0);
  expect(pi.depth[i]).toBe(depth);
  expect(Math.abs(pi.ead[i] - ead)).toBeLessThanOrEqual(100);
  expect(Math.abs(pi.end[i] - end)).toBeLessThanOrEqual(100);
  expect(Math.abs(pi.eadd[i] - eadd)).toBeLessThanOrEqual(100);
});
