// AI-generated (Claude)
// subsurface/tests/testsurfacegf.cpp, every case of it: the surface gradient factor at the end
// of a dive, and what of it the next dive starts with.

import { beforeEach, describe, expect, it } from 'vitest';

import { setGf } from '../../modules/ssrf-core/src/core/deco';
import {
  depthToMbar,
  endtime,
  getOrCreateCylinder,
  getSurfacePressure,
  totaltime,
} from '../../modules/ssrf-core/src/core/dive';
import {
  makeManuallyAddedDiveDc,
  prepareSample,
} from '../../modules/ssrf-core/src/core/divecomputer';
import {
  clearDiveFileData,
  endSurfaceGf,
  overlapsOtherDive,
  recordDive,
} from '../../modules/ssrf-core/src/core/divelist';
import { resetCylinders } from '../../modules/ssrf-core/src/core/equipment';
import { DiveMode } from '../../modules/ssrf-core/src/core/gas';
import {
  CylinderUse,
  Dive,
  DiveComputer,
  DiveTrip,
  state,
} from '../../modules/ssrf-core/src/core/model';
import { CcrPo2Loop } from '../../modules/ssrf-core/src/core/po2';
import { defaultPrefs, prefs } from '../../modules/ssrf-core/src/core/prefs';
import { createPlotInfoNew } from '../../modules/ssrf-core/src/core/profile';
import { addDiveToTrip, putTrip } from '../../modules/ssrf-core/src/core/trip';

const ATM = 1013;
const START = 1000000000;

beforeEach(() => {
  clearDiveFileData();
  Object.assign(prefs, defaultPrefs());
  setGf(30, 75);
});

/** Seconds and mm, and for a rebreather what its setpoint and its three cells say. */
type Sample = { time: number; depth: number; setpoint?: number; cells?: number };

function addSamples(dc: DiveComputer, samples: Sample[]): void {
  for (const { time, depth, setpoint = 0, cells = 0 } of samples) {
    const i = prepareSample(dc);
    dc.samples.time.set(i, time);
    dc.samples.depth.set(i, depth);
    dc.samples.setpoint.set(i, setpoint);
    for (let cell = 0; cell < 3; cell += 1) dc.samples.o2sensor[cell].set(i, cells);
  }
}

/** Down by `descent`, and up again between `bottom` and `total`. */
type Times = { descent: number; bottom: number; total: number };
const SHORT: Times = { descent: 120, bottom: 540, total: 660 };
const SHALLOW: Times = { descent: 30, bottom: 270, total: 300 };
const LONG: Times = { descent: 120, bottom: 7000, total: 7200 };

const squareSamples = (depth: number, { descent, bottom, total }: Times): Sample[] => [
  { time: 0, depth: 0 },
  { time: descent, depth },
  { time: bottom, depth },
  { time: total, depth: 0 },
];

/** makeSquareDive(): as a computer's log, where the dive itself knows nothing yet. */
function squareDive(number: number, when: number, depth: number, times: Times): Dive {
  const dive = new Dive();
  dive.number = number;
  dive.when = when;
  const cylinder = getOrCreateCylinder(dive, 0);
  cylinder.size = 15000;
  cylinder.workingpressure = 200000;
  resetCylinders(dive, true);
  const dc = dive.dcs[0];
  dc.model = 'subsurface test dc';
  dc.when = when;
  dc.surfacePressure = ATM;
  addSamples(dc, squareSamples(depth, times));
  dc.duration = times.total;
  return dive;
}

/**
 * makeCcrSquareDive(): the setpoint stays. The cells, if any, read the same until the last
 * sample, where they read `tail`. They are there also if the computer claims to have none.
 */
function ccrSquareDive(
  when: number,
  times: Times,
  setpoint: number,
  noO2sensors: number,
  tail?: number,
): Dive {
  const dive = squareDive(1, when, 30000, times);
  dive.cylinders[0].size = 3000;
  dive.cylinders[0].cylinderUse = CylinderUse.DILUENT;
  const dc = dive.dcs[0];
  dc.divemode = DiveMode.CCR;
  dc.noO2sensors = noO2sensors;
  dc.samples.clear();
  addSamples(
    dc,
    squareSamples(30000, times).map((sample, i) => ({
      ...sample,
      setpoint,
      cells: tail === undefined ? 0 : i === 3 ? tail : setpoint,
    })),
  );
  return dive;
}

/** appendTrailingSurfaceTail(): a computer that logs on after the diver is out. */
function appendTail(dive: Dive, count: number, interval: number): void {
  const { samples } = dive.dcs[0];
  const last = samples.time.get(samples.length - 1);
  addSamples(
    dive.dcs[0],
    Array.from({ length: count }, (_, i) => ({ time: last + (i + 1) * interval, depth: 0 })),
  );
}

const log = () => state.log;
const record = (...dives: Dive[]): void => dives.forEach((dive) => recordDive(log().dives, dive));
const logged = (index: number): Dive => log().dives[index];
const endGf = (dive: Dive): number | undefined => endSurfaceGf(log().dives, dive);

function addTrip(...indices: number[]): void {
  const trip = new DiveTrip();
  putTrip(log().trips, trip);
  for (const index of indices) addDiveToTrip(trip, logged(index));
}

const plot = (dive: Dive) => createPlotInfoNew(dive, dive.dcs[0], null);

describe('endSurfaceGf', () => {
  it('testEndSurfaceGfSquareDive', () => {
    record(squareDive(1, START, 30000, SHORT));
    const gf = endGf(logged(0))!;
    expect(gf).toBeGreaterThan(0);
    const pi = plot(logged(0));
    let last = -1;
    for (let i = 0; i < pi.nr; i += 1) if (pi.sec[i] <= totaltime(logged(0))) last = i;
    expect(last).toBeGreaterThanOrEqual(0);
    expect(Math.abs(gf - pi.surfaceGf[last])).toBeLessThanOrEqual(1);
  });

  it('testEndSurfaceGfRepetitiveDive', () => {
    record(squareDive(1, START, 30000, SHORT));
    const second = endtime(logged(0)) + 120;
    record(squareDive(2, second, 10000, SHALLOW));
    addTrip(0, 1);
    const withPredecessor = endGf(logged(1))!;

    clearDiveFileData();
    record(squareDive(2, second, 10000, SHALLOW));
    expect(withPredecessor).toBeGreaterThan(endGf(logged(0))!);
  });

  it('testEndSurfaceGfNoSamples', () => {
    record(new Dive());
    expect(endGf(logged(0))).toBeUndefined();
  });

  // testEndSurfaceGfOverlappingDives asks for the later one, and
  // testEndSurfaceGfOverlappingDivesEarlierMember for the earlier one, which the walk back to
  // the dives before never meets.
  it.each([
    ['testEndSurfaceGfOverlappingDives', 1],
    ['testEndSurfaceGfOverlappingDivesEarlierMember', 0],
  ])('%s', (_, asked) => {
    record(squareDive(1, START, 30000, SHORT), squareDive(2, START + 600, 10000, SHALLOW));
    expect(endGf(logged(asked))).toBeUndefined();
  });

  // The long dive is still going on when the third starts, but is not next to it in the table
  // nor in its trip.
  it('testEndSurfaceGfNonAdjacentOverlap', () => {
    record(
      squareDive(1, START, 30000, LONG),
      squareDive(2, START + 500, 10000, SHALLOW),
      squareDive(3, START + 1000, 10000, SHALLOW),
    );
    addTrip(1, 2);
    expect(endtime(logged(1))).toBeLessThanOrEqual(logged(2).when);
    expect(endGf(logged(2))).toBeUndefined();
  });

  it('testEndSurfaceGfOneDiveInsideAnother', () => {
    record(squareDive(1, START, 30000, LONG), squareDive(2, START + 1000, 10000, SHALLOW));
    expect(logged(1).when).toBeGreaterThan(logged(0).when);
    expect(endtime(logged(1))).toBeLessThan(endtime(logged(0)));
    expect(endGf(logged(0))).toBeUndefined();
    expect(endGf(logged(1))).toBeUndefined();
  });

  describe('two dives that overlap, before one that they do not', () => {
    beforeEach(() => {
      record(
        squareDive(1, START, 30000, LONG),
        squareDive(2, START + 500, 10000, SHALLOW),
        squareDive(3, START + 8000, 10000, SHALLOW),
      );
      expect(logged(1).when).toBeLessThan(endtime(logged(0)));
      expect(overlapsOtherDive(log().dives, logged(2))).toBe(false);
    });

    it('testEndSurfaceGfPredecessorsOverlapSameTrip', () => {
      addTrip(0, 1, 2);
      expect(endGf(logged(2))).toBeUndefined();
    });

    it('testEndSurfaceGfOtherTripOverlapDoesNotAffectDive', () => {
      addTrip(0, 1);
      addTrip(2);
      expect(endGf(logged(2))).toBeDefined();
    });
  });

  // Tissues are carried over within a trip only, however close the dives are.
  it('testEndSurfaceGfCrossTripWithin48hUnaffected', () => {
    record(squareDive(1, START, 30000, SHORT));
    const when = endtime(logged(0)) + 120;
    record(squareDive(2, when, 10000, SHALLOW));
    addTrip(0);
    addTrip(1);
    const withOther = endGf(logged(1));
    expect(withOther).toBeDefined();

    clearDiveFileData();
    record(squareDive(2, when, 10000, SHALLOW));
    expect(endGf(logged(0))).toBe(withOther);
  });

  it('testEndSurfaceGfNotInTableOverlapsTableEntry', () => {
    record(squareDive(1, START, 30000, SHORT));
    const other = squareDive(2, START + 300, 10000, SHALLOW);
    expect(endtime(logged(0))).toBeGreaterThan(other.when);
    expect(endGf(other)).toBeUndefined();
  });

  it('testEndSurfaceGfSimultaneousDives', () => {
    record(squareDive(1, START, 30000, SHORT), squareDive(2, START, 10000, SHALLOW));
    expect(endGf(logged(0))).toBeUndefined();
    expect(endGf(logged(1))).toBeUndefined();
  });

  // The tissues are those of the first computer, which ended before the second did.
  it('testEndSurfaceGfUnaccountedMultiDcTail', () => {
    const dive = squareDive(1, START, 30000, SHORT);
    const second = new DiveComputer();
    second.model = 'subsurface test dc 2';
    second.when = START;
    second.surfacePressure = ATM;
    addSamples(second, [
      { time: 0, depth: 0 },
      { time: 120, depth: 30000 },
      { time: 540, depth: 30000 },
      { time: 870, depth: 30000 },
      { time: 900, depth: 0 },
    ]);
    second.duration = 900;
    dive.dcs.push(second);
    record(dive);
    const { samples } = logged(0).dcs[0];
    expect(samples.time.get(samples.length - 1)).toBeLessThan(totaltime(logged(0)));
    expect(endGf(logged(0))).toBeUndefined();
  });
});

describe('what the next dive starts with', () => {
  /** The surface GF at the start of a dive that begins `interval` after `first` ends. */
  function startAfter(first: Dive, interval: number): number {
    clearDiveFileData();
    setGf(30, 70);
    record(first);
    record(squareDive(2, endtime(logged(0)) + interval, 10000, SHALLOW));
    return plot(logged(1)).surfaceGf[0];
  }

  // Samples after the end of a dive used to count twice, as a part of it and as surface time.
  it.each([
    [
      'testSurfaceTailLengthInvarianceOc',
      () => squareDive(1, START, 30000, { descent: 120, bottom: 5390, total: 5400 }),
    ],
    [
      'testSurfaceTailLengthInvarianceCcr',
      () => ccrSquareDive(START, { descent: 120, bottom: 5390, total: 5400 }, 1300, 0),
    ],
  ])('%s', (_, build) => {
    const withTail = build();
    appendTail(withTail, 29, 10);
    const short = startAfter(build(), 400);
    expect(short).toBeGreaterThan(1);
    expect(startAfter(withTail, 400)).toBe(short);
  });

  it('testSurfacePressureConsistency', () => {
    const edited = squareDive(1, START, 20000, { descent: 60, bottom: 600, total: 660 });
    edited.surfacePressure = 990;
    record(edited);
    expect(edited.surfacePressure).toBe(990);
    expect(edited.dcs[0].surfacePressure).toBe(ATM);
    // That of the computer, as for the pressures during the dive.
    expect(getSurfacePressure(edited)).toBe(depthToMbar(edited, 0));
    expect(getSurfacePressure(edited)).toBe(ATM);

    const manual = new Dive();
    manual.number = 2;
    manual.when = START + 10000;
    makeManuallyAddedDiveDc(manual.dcs[0]);
    manual.surfacePressure = 990;
    const cylinder = getOrCreateCylinder(manual, 0);
    cylinder.size = 15000;
    cylinder.workingpressure = 200000;
    resetCylinders(manual, true);
    record(manual);
    expect(getSurfacePressure(manual)).toBe(990);
    expect(getSurfacePressure(manual)).toBe(depthToMbar(manual, 0));
  });

  it('testSurfaceGfCarryover', () => {
    setGf(30, 70);
    record(squareDive(1, START, 30000, SHORT));
    record(squareDive(2, endtime(logged(0)) + 120, 10000, SHALLOW));
    const first = plot(logged(0));
    const end = first.surfaceGf[first.nr - 1];
    expect(end).toBeGreaterThan(1);
    const second = plot(logged(1));
    expect(second.nr).toBeGreaterThan(2);
    // The samples start at point 2. Point 0 has the tissues of the dive before as well.
    expect(second.surfaceGf[0]).toBeGreaterThan(1);
    expect(second.surfaceGf[2]).toBe(second.surfaceGf[0]);
    expect(second.surfaceGf[2]).toBeLessThanOrEqual(end);
    expect(second.surfaceGf[2]).toBeGreaterThan(end * 0.5);
  });

  it('testCcrPo2CarryoverSensorVsSetpoint', () => {
    const start = startAfter(ccrSquareDive(START, SHORT, 1300, 3, 700), 120);
    const first = plot(logged(0));
    const end = first.surfaceGf[first.nr - 1];
    expect(end).toBeGreaterThan(1);
    expect(start).toBeLessThanOrEqual(end);
    expect(start).toBeGreaterThan(end * 0.5);
  });

  it('testCcrPo2CarryoverSensorless', () => {
    const run = (stray?: number): number => {
      clearDiveFileData();
      setGf(30, 70);
      record(ccrSquareDive(START, SHORT, 1300, 0, stray));
      // Recording the dive counts the cells that have readings. The case is about a computer
      // that does not claim them.
      logged(0).dcs[0].noO2sensors = 0;
      record(squareDive(2, endtime(logged(0)) + 120, 10000, SHALLOW));
      return plot(logged(1)).surfaceGf[0];
    };
    const without = run();
    expect(without).toBeGreaterThan(1);
    expect(run(700)).toBe(without);
  });

  // Of 1000, 700 and 900 the vote leaves out 700. The cell without a reading has no vote.
  it('testCcrPo2VotingSparseSensors', () => {
    const dc = new DiveComputer();
    dc.divemode = DiveMode.CCR;
    dc.noO2sensors = 4;
    expect(new CcrPo2Loop(dc).next([1000, 0, 700, 900, 0, 0], 0, 3000)).toBe(950);
  });
});
