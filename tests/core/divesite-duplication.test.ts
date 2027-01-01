// AI-generated (Claude)
// subsurface/tests/testdivesiteduplication.cpp, and the table of dive sites.

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

import { addDiveToSite, makeDiveSite, mergeSite } from '../../modules/ssrf-core/src/core/divesite';
import {
  allocOrGet,
  createSite,
  getByGpsProximity,
  getByUuid,
  purgeEmpty,
} from '../../modules/ssrf-core/src/core/divesitetable';
import { Dive, DiveLog, type DiveSite } from '../../modules/ssrf-core/src/core/model';
import { parseXmlBuffer } from '../../modules/ssrf-core/src/core/parse-xml';
import { sha1 } from '../../modules/ssrf-core/src/core/sha1';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';
import { createLocation } from '../../modules/ssrf-core/src/core/units';
import { fixture } from '../harness/fixtures';

it('testReadV2', () => {
  const log = new DiveLog();
  const text = readFileSync(fixture('TwoTimesTwo.ssrf'), 'utf8');
  expect(runSteps(parseXmlBuffer(text, 'TwoTimesTwo.ssrf', log))).toBe(0);
  expect(log.sites).toHaveLength(2);
});

it('makes the uuid from the texts, and never twice', () => {
  const sites: DiveSite[] = [];
  const first = createSite(sites, 'abc');
  // The start of a9993e36 4706816a ba3e2571 7850c26c 9cd0d89d, read as little endian.
  expect(first.uuid).toBe(0x363e99a9);
  expect(createSite(sites, 'abc').uuid).toBe(0x363e99aa);
  expect(getByUuid(sites, first.uuid)).toBe(first);
  expect(allocOrGet(sites, 5).uuid).toBe(5);
  expect(allocOrGet(sites, 5)).toBe(sites[0]);
  expect(sites.map((site) => site.uuid)).toEqual([5, 0x363e99a9, 0x363e99aa]);
});

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

it.each([
  ['', 'da39a3ee5e6b4b0d3255bfef95601890afd80709'],
  [
    'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq',
    '84983e441c3bd26ebaae4aa1f95129e5e54670f1',
  ],
  ['a'.repeat(1000), '291e9a6c66994949b57ba5e650361e98fc36b1ba'],
])('sha1 of %j', (text, hash) => {
  expect(hex(sha1(text))).toBe(hash);
});

it('finds the closest site', () => {
  const sites: DiveSite[] = [];
  createSite(sites, 'far', createLocation(47.01, 11));
  const near = createSite(sites, 'near', createLocation(47.001, 11));
  createSite(sites, 'nowhere');
  expect(getByGpsProximity(sites, createLocation(47, 11), 200)).toBe(near);
  expect(getByGpsProximity(sites, createLocation(47, 11), 100)).toBeNull();
});

it('merges two sites', () => {
  const a = makeDiveSite('Here');
  const b = makeDiveSite('There', createLocation(1, 2));
  b.notes = 'deep';
  mergeSite(a, b);
  expect(a).toMatchObject({
    name: '(Here) or (There)',
    notes: 'deep',
    location: { lat: 1000000, lon: 2000000 },
  });
});

it('takes the dives off an empty site', () => {
  const site = makeDiveSite();
  const dive = new Dive();
  addDiveToSite(site, dive);
  purgeEmpty([site]);
  expect(dive.diveSite).toBeNull();
  expect(site.dives).toEqual([]);
});
