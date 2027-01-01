// AI-generated (Claude)
// subsurface/tests/testmerge.cpp: importing one log into another, and merging weights. Then
// what upstream does not test: the trips of an import, dives after one another and the CNS.

import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';

import { cloneDive, createMergedDive, endtime } from '../../modules/ssrf-core/src/core/dive';
import {
  addEvent,
  makeManuallyAddedDiveDc,
  prepareSample,
} from '../../modules/ssrf-core/src/core/divecomputer';
import {
  clearDiveFileData,
  fixupDive,
  mergeDiveList,
  putDive,
  recordDive,
  splitDive,
  splitDivecomputer,
} from '../../modules/ssrf-core/src/core/divelist';
import {
  addImportedDives,
  ImportFlags,
  processImportedDives,
} from '../../modules/ssrf-core/src/core/divelog';
import {
  Cylinder,
  Dive,
  DiveLog,
  DiveTrip,
  SampleEvent,
  state,
  WeightSystem,
} from '../../modules/ssrf-core/src/core/model';
import { parseXmlBuffer } from '../../modules/ssrf-core/src/core/parse-xml';
import { saveDivesBuffer } from '../../modules/ssrf-core/src/core/save-xml';
import { runSteps } from '../../modules/ssrf-core/src/core/steps';
import { addDiveToTrip, putTrip } from '../../modules/ssrf-core/src/core/trip';
import { fixture } from '../harness/fixtures';

beforeEach(clearDiveFileData);

const read = (name: string): string => readFileSync(fixture(name), 'utf8');

function load(name: string): DiveLog {
  const log = new DiveLog();
  expect(runSteps(parseXmlBuffer(read(name), name, log))).toBe(0);
  return log;
}

const lines = (text: string): string[] => text.split('\n').map((line) => line.trim());

describe('testmerge.cpp', () => {
  const written = (): string[] => lines(saveDivesBuffer(state.log, false, false).join(''));

  it.each([
    { name: 'testMergeEmpty', first: 'test47.xml', second: 'test48.xml', merged: 'test47+48.xml' },
    {
      name: 'testMergeBackwards',
      first: 'test48.xml',
      second: 'test47.xml',
      merged: 'test48+47.xml',
    },
  ])('$name', ({ first, second, merged }) => {
    addImportedDives(state.log, load(first), ImportFlags.MERGE_ALL_TRIPS);
    addImportedDives(state.log, load(second), ImportFlags.MERGE_ALL_TRIPS);
    expect(written()).toEqual(lines(read(merged)));
  });

  it('testParseMerge (testparse.cpp)', () => {
    for (const name of ['ostc.xml', 'vyper.xml']) {
      expect(runSteps(parseXmlBuffer(read(name), name, state.log))).toBe(0);
    }
    expect(written()).toEqual(lines(read('mergedVyperOstc.xml')));
  });

  it('testParseMergeTankSensors (testparse.cpp)', () => {
    const name = 'test-tank-sensor-mapping.xml';
    expect(runSteps(parseXmlBuffer(read(name), name, state.log))).toBe(0);
    addImportedDives(
      state.log,
      load('test-tank-sensor-mapping-merge.xml'),
      ImportFlags.MERGE_ALL_TRIPS,
    );
    expect(written()).toEqual(lines(read('merged-tank-sensors.xml')));
  });

  it('testReimportDoesNotReplaceUnchangedDives', () => {
    const process = (log: DiveLog) =>
      processImportedDives(state.log, log, ImportFlags.MERGE_ALL_TRIPS);
    addImportedDives(state.log, load('test47.xml'), ImportFlags.MERGE_ALL_TRIPS);
    expect(state.log.dives).toHaveLength(1);

    let result = process(load('test47.xml'));
    expect(result.divesToAdd).toHaveLength(0);
    expect(result.divesToRemove).toHaveLength(0);

    let log = load('test47.xml');
    log.dives[0].notes = 'Changed during import';
    result = process(log);
    expect(result.divesToAdd).toHaveLength(1);
    expect(result.divesToRemove).toHaveLength(1);

    log = load('test47.xml');
    const added = cloneDive(log.dives[0]);
    added.when += 24 * 60 * 60;
    added.dcs[0].when += 24 * 60 * 60;
    putDive(log.dives, added);
    result = process(log);
    expect(result.divesToAdd).toHaveLength(1);
    expect(result.divesToRemove).toHaveLength(0);
  });

  describe('testMergeWeights', () => {
    const kg = (weight: number, description = 'belt') =>
      new WeightSystem(weight * 1000, description);
    it.each([
      // Both dives have 3 x 1 kg: exactly 3, not 1 (upstream's bug 4888).
      { name: 'the same', a: [1, 1, 1], b: [1, 1, 1], merged: [1, 1, 1] },
      { name: 'a has more', a: [1, 1, 1], b: [1, 1], merged: [1, 1, 1] },
      { name: 'b has more', a: [1], b: [1, 1, 1], merged: [1, 1, 1] },
      { name: 'mixed', a: [1, 2], b: [1, 1], merged: [1, 2, 1] },
      { name: 'b has none', a: [1, 1], b: [], merged: [1, 1] },
      { name: 'none at all', a: [], b: [], merged: [] },
    ])('$name', ({ a, b, merged }) => {
      const diveA = new Dive();
      const diveB = new Dive();
      diveA.weightsystems = a.map((weight) => kg(weight));
      diveB.weightsystems = b.map((weight) => kg(weight));
      expect(createMergedDive(diveA, diveB, 0, false).weightsystems).toEqual(
        merged.map((weight) => kg(weight)),
      );
    });

    it('keeps distinct ones', () => {
      const a = new Dive();
      const b = new Dive();
      a.weightsystems = [kg(2, 'ankle')];
      b.weightsystems = [kg(3)];
      expect(createMergedDive(a, b, 0, false).weightsystems).toEqual([kg(2, 'ankle'), kg(3)]);
    });
  });
});

/** 20 m for 20 minutes, from a tank with a transmitter. */
function makeDive(when: number, model = 'Test', start = 200000, end = 100000): Dive {
  const dive = new Dive();
  dive.when = when;
  const cylinder = new Cylinder();
  cylinder.size = 12000;
  dive.cylinders = [cylinder];
  const dc = dive.dcs[0];
  dc.when = when;
  dc.model = model;
  for (const [time, depth, pressure] of [
    [0, 0, 0],
    [60, 20000, start],
    [600, 20000, (start + end) / 2],
    [1140, 20000, end],
    [1200, 0, 0],
  ]) {
    const index = prepareSample(dc);
    dc.samples.time.set(index, time);
    dc.samples.depth.set(index, depth);
    dc.samples.addPressure(index, 0, pressure);
  }
  fixupDive([], dive);
  return dive;
}

const when = 1000000000;

describe('merging two parts of a dive', () => {
  const merge = (...dives: Dive[]): Dive => {
    for (const dive of dives) putDive(state.log.dives, dive);
    return mergeDiveList(state.log.dives, dives).dive!;
  };

  it('has the diver at the surface in between', () => {
    const merged = merge(makeDive(when), makeDive(when + 1800, 'Test', 90000, 50000));
    expect(merged.dcs).toHaveLength(1);
    const { samples } = merged.dcs[0];
    const at = (i: number) => [samples.time.get(i), samples.depth.get(i)];
    expect(Array.from({ length: samples.length }, (_, i) => at(i))).toEqual([
      [0, 0],
      [60, 20000],
      [600, 20000],
      [1140, 20000],
      [1200, 0],
      [1220, 0],
      [1780, 0],
      [1800, 0],
      [1860, 20000],
      [2400, 20000],
      [2940, 20000],
      [3000, 0],
    ]);
    expect(merged.duration).toBe(2400);
    expect(merged.cylinders).toHaveLength(1);
    expect(merged.cylinders[0].sampleStart).toBe(200000);
  });

  it('is undone by splitting it', () => {
    const merged = merge(makeDive(when), makeDive(when + 1800));
    merged.number = 7;
    state.log.dives = [merged];
    const [first, second] = splitDive(state.log.dives, merged)!;
    expect([first.when, second.when]).toEqual([when, when + 1800]);
    // It ends with its last sample under water.
    expect([endtime(first) - when, endtime(second) - when]).toEqual([1140, 3000]);
    // It was the last dive of the log.
    expect([first.number, second.number]).toEqual([7, 8]);
    expect(merged.dcs[0].samples.length).toBe(12);
  });

  // C++ loses these: the merged dive has a made up profile instead.
  it('keeps the profile of a computer that only the first has', () => {
    const first = makeDive(when);
    first.dcs.push(makeDive(when, 'Backup').dcs[0]);
    addEvent(first.dcs[1], 300, SampleEvent.BOOKMARK, 0, 0, 'bookmark');
    const merged = merge(first, makeDive(when + 1800));
    expect(merged.dcs.map((dc) => dc.samples.length)).toEqual([12, 5]);
    expect(merged.dcs[1].events.map((event) => event.name)).toEqual(['bookmark']);
  });

  it('keeps the id of a transmitter that is no number of a cylinder', () => {
    const dives = [makeDive(when), makeDive(when + 1800)];
    for (const { dcs } of dives) {
      for (let i = 1; i < 4; i += 1) dcs[0].samples.sensor[0].set(i, 4711);
      dcs[0].tankSensorMappings = [{ sensorId: 4711, cylinderIndex: 0 }];
    }
    const merged = merge(...dives);
    expect(merged.dcs[0].tankSensorMappings).toEqual([{ sensorId: 4711, cylinderIndex: 0 }]);
    expect(merged.dcs[0].samples.sensor[0].get(1)).toBe(4711);
    expect(merged.cylinders[0].sampleStart).toBe(200000);
  });

  it('leaves the originals as they are', () => {
    const a = makeDive(when);
    const b = makeDive(when + 1800);
    const before = structuredClone({ a: a.dcs, b: b.dcs, cylinders: a.cylinders });
    merge(a, b);
    expect(structuredClone({ a: a.dcs, b: b.dcs, cylinders: a.cylinders })).toEqual(before);
  });
});

it('splits off a computer', () => {
  const dive = makeDive(when);
  dive.dcs.push(makeDive(when, 'Backup').dcs[0]);
  const [others, one] = splitDivecomputer([dive], dive, 1)!;
  expect(others.dcs.map((dc) => dc.model)).toEqual(['Test']);
  expect(one.dcs.map((dc) => dc.model)).toEqual(['Backup']);
  expect(new Set([dive.id, others.id, one.id]).size).toBe(3);
  expect(splitDivecomputer([dive], dive, 2)).toBeNull();
  expect(splitDivecomputer([others], others, 0)).toBeNull();
});

describe('importing', () => {
  const inTrip = (log: DiveLog, location: string, ...dives: Dive[]): DiveTrip => {
    const trip = new DiveTrip();
    trip.location = location;
    for (const dive of dives) {
      putDive(log.dives, dive);
      addDiveToTrip(trip, dive);
    }
    putTrip(log.trips, trip);
    return trip;
  };

  it('puts the new dives of a trip with those that are known', () => {
    // Two trips within three days: the first that overlaps is the wrong one.
    inTrip(state.log, 'wrong', makeDive(when));
    const right = inTrip(state.log, 'right', makeDive(when + 86400));
    const log = new DiveLog();
    inTrip(log, 'other name', makeDive(when + 86400), makeDive(when + 90000));
    addImportedDives(state.log, log, ImportFlags.MERGE_ALL_TRIPS);
    expect(state.log.dives).toHaveLength(3);
    expect(state.log.trips).toHaveLength(2);
    expect(right.dives.map((dive) => dive.when)).toEqual([when + 86400, when + 90000]);
  });

  it('knows a dive added by hand by its figures', () => {
    const byHand = (depth: number): Dive => {
      const dive = new Dive();
      dive.when = when;
      makeManuallyAddedDiveDc(dive.dcs[0]);
      Object.assign(dive.dcs[0], { when, duration: 1800, maxdepth: depth });
      return dive;
    };
    recordDive(state.log.dives, byHand(20000));
    const log = new DiveLog();
    const same = byHand(20000);
    same.notes = 'new';
    recordDive(log.dives, same);
    recordDive(log.dives, byHand(30000));
    addImportedDives(state.log, log, ImportFlags.MERGE_ALL_TRIPS);
    expect(state.log.dives.map((dive) => [dive.maxdepth, dive.notes, dive.dcs.length])).toEqual(
      expect.arrayContaining([
        [20000, 'new', 1],
        [30000, '', 1],
      ]),
    );
    expect(state.log.dives).toHaveLength(2);
  });
});
