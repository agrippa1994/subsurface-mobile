// AI-generated (Claude)
// subsurface/tests/testotucns.cpp: the OTU and CNS of a dive. Upstream's file tells at length
// why each of the numbers is what it is.

import { beforeEach, describe, expect, it } from 'vitest';

import { addGasSwitchEvent, getOrCreateCylinder } from '../../modules/ssrf-core/src/core/dive';
import { prepareSample } from '../../modules/ssrf-core/src/core/divecomputer';
import {
  clearDiveFileData,
  recordDive,
  updateCylinderRelatedInfo,
} from '../../modules/ssrf-core/src/core/divelist';
import { resetCylinders } from '../../modules/ssrf-core/src/core/equipment';
import { DiveMode, GASMIX_AIR, type GasMix } from '../../modules/ssrf-core/src/core/gas';
import { CylinderUse, Dive, state } from '../../modules/ssrf-core/src/core/model';
import { lrint } from '../../modules/ssrf-core/src/core/numeric';

beforeEach(clearDiveFileData);

const WHEN = 1000000000;

function addTank(dive: Dive, index: number, gasmix: GasMix, size: number): void {
  Object.assign(getOrCreateCylinder(dive, index), { gasmix, size, workingpressure: 200000 });
  resetCylinders(dive, true);
}

/** Depth in m, and when the descent ends, the ascent begins and the dive ends. */
function makeSquareDive(depth: number, times: number[], gasmix = GASMIX_AIR, when = WHEN): Dive {
  const dive = new Dive();
  dive.number = 1;
  dive.when = when;
  addTank(dive, 0, gasmix, 15000);
  const dc = dive.dcs[0];
  Object.assign(dc, { model: 'subsurface test dc', when, surfacePressure: 1013 });
  [0, ...times].forEach((time, i) => {
    const index = prepareSample(dc);
    dc.samples.time.set(index, time);
    dc.samples.depth.set(index, i === 1 || i === 2 ? depth * 1000 : 0);
  });
  dc.duration = times[2];
  return dive;
}

/** s, m, mbar, and the mbar of the cells */
type CcrPoint = [time: number, depth: number, setpoint: number, cells: number[]];

function makeCcrDive(divemode: DiveMode, noO2sensors: number, points: CcrPoint[]): Dive {
  const dive = new Dive();
  dive.number = 1;
  dive.when = WHEN;
  addTank(dive, 0, GASMIX_AIR, 3000);
  // With an open circuit cylinder it would be a bailout from the start.
  dive.cylinders[0].cylinderUse =
    divemode === DiveMode.PSCR ? CylinderUse.OC_GAS : CylinderUse.DILUENT;
  const dc = dive.dcs[0];
  Object.assign(dc, {
    model: 'subsurface test ccr dc',
    when: WHEN,
    surfacePressure: 1013,
    divemode,
    noO2sensors,
  });
  for (const [time, depth, setpoint, cells] of points) {
    const index = prepareSample(dc);
    dc.samples.time.set(index, time);
    dc.samples.depth.set(index, lrint(depth * 1000));
    dc.samples.setpoint.set(index, setpoint);
    cells.forEach((cell, i) => dc.samples.o2sensor[i].set(index, cell));
    dc.duration = time;
  }
  return dive;
}

function record(dive: Dive): { otu: number; maxcns: number } {
  recordDive(state.log.dives, dive);
  return { otu: dive.otu, maxcns: dive.maxcns };
}

describe('open circuit', () => {
  it('testOcAirUnchanged', () => {
    expect(record(makeSquareDive(30, [120, 540, 660]))).toEqual({ otu: 6, maxcns: 2 });
  });
  it('testOcAirShallowSubThreshold', () => {
    expect(record(makeSquareDive(10, [60, 300, 360]))).toEqual({ otu: 0, maxcns: 0 });
  });
  it('testOcThresholdCrossing', () => {
    const dive = makeSquareDive(20, [60, 60, 120], { o2: 300, he: 0 });
    expect(record(dive)).toEqual({ otu: 1, maxcns: 0 });
  });
});

const square = (setpoint: number, cells: number[]): CcrPoint[] => [
  [0, 0, setpoint, cells],
  [60, 30, setpoint, cells],
  [540, 30, setpoint, cells],
  [660, 0, setpoint, cells],
];
const flat = (depth: number, cells: number[]): CcrPoint[] => [
  [0, depth, 1200, cells],
  [600, depth, 1200, cells],
];
const pscr: CcrPoint[] = [
  [0, 0, 0, []],
  [60, 30, 0, []],
  [300, 30, 0, []],
  [360, 0, 0, []],
];

describe('rebreathers', () => {
  const { CCR, PSCR } = DiveMode;
  it.each([
    {
      name: 'testCcrSensorsAgreeUnchanged',
      dive: makeCcrDive(CCR, 3, [
        [0, 10, 1200, [1200, 1200, 1200]],
        [300, 30, 1200, [1200, 1200, 1200]],
        [600, 10, 1200, [1200, 1200, 1200]],
      ]),
      otu: 13,
      maxcns: 5,
    },
    {
      name: 'testCcrSetpointNoCellData',
      dive: makeCcrDive(CCR, 0, square(1300, [])),
      otu: 16,
      maxcns: 6,
    },
    {
      name: 'testCcrDeclaredSensorsNoCellData',
      dive: makeCcrDive(CCR, 3, square(1300, [0, 0, 0])),
      otu: 16,
      maxcns: 6,
    },
    {
      name: 'testCcrSensor0SilentOtherSensorsAgree',
      dive: makeCcrDive(CCR, 3, flat(20, [0, 1000, 1000])),
      otu: 10,
      maxcns: 3,
    },
    {
      name: 'testCcrSensor0Dropout',
      dive: makeCcrDive(CCR, 3, [
        [0, 20, 1200, [1200, 1200, 1200]],
        [300, 20, 1200, [0, 1000, 1000]],
        [600, 20, 1200, [0, 1000, 1000]],
        [900, 20, 1200, [1200, 1200, 1200]],
      ]),
      otu: 18,
      maxcns: 6,
    },
    {
      name: 'testCcrSensor0VotedOutDrift',
      dive: makeCcrDive(CCR, 3, flat(20, [1600, 1200, 1200])),
      otu: 13,
      maxcns: 5,
    },
    {
      name: 'testCcrAmbientClamp',
      dive: makeCcrDive(CCR, 1, flat(1, [1600, 0, 0])),
      otu: 12,
      maxcns: 4,
    },
    {
      name: 'testPscrSensorsAgreeUnchanged',
      dive: makeCcrDive(PSCR, 2, [
        [0, 10, 1200, [1200, 1200, 0]],
        [300, 25, 1200, [1200, 1200, 0]],
        [600, 10, 1200, [1200, 1200, 0]],
      ]),
      otu: 13,
      maxcns: 5,
    },
    { name: 'testPscrNoO2Sensors', dive: makeCcrDive(PSCR, 0, pscr), otu: 1, maxcns: 1 },
    {
      name: 'testPscrDeclaredSensorsNoCellData',
      dive: makeCcrDive(PSCR, 2, pscr),
      otu: 1,
      maxcns: 1,
    },
  ])('$name', ({ dive, otu, maxcns }) => {
    expect(record(dive)).toEqual({ otu, maxcns });
  });

  it('testCcrNoO2SensorsStrayCell', () => {
    const dive = makeCcrDive(CCR, 3, flat(20, [1600, 0, 0]));
    recordDive(state.log.dives, dive);
    // Fixing it up once more would count the cells.
    dive.dcs[0].noO2sensors = 0;
    dive.otu = 0;
    dive.cns = 0;
    dive.maxcns = 0;
    updateCylinderRelatedInfo(state.log.dives, dive);
    expect(dive).toMatchObject({ otu: 19, maxcns: 21 });
  });

  it('testCcrBailoutSilentCells', () => {
    const dive = makeCcrDive(CCR, 3, [
      [0, 20, 1200, [1200, 1200, 1200]],
      [600, 20, 1200, [0, 0, 0]],
      [900, 20, 1200, [0, 0, 0]],
      [1200, 20, 1200, [0, 0, 0]],
    ]);
    addTank(dive, 1, { o2: 500, he: 0 }, 11000);
    addGasSwitchEvent(dive, dive.dcs[0], 600, 1);
    expect(record(dive)).toEqual({ otu: 31, maxcns: 14 });
  });
});

it('carries over what is left of the CNS of the dive before', () => {
  const make = (when: number) => makeSquareDive(30, [120, 3000, 3200], { o2: 320, he: 0 }, when);
  const first = make(WHEN);
  const second = make(WHEN + 3200 + 90 * 60);
  const late = make(WHEN + 200000);
  const alone = record(first).maxcns;
  expect(alone).toBeGreaterThan(10);
  // Half of it is gone after 90 minutes.
  expect(Math.abs(record(second).maxcns - alone * 1.5)).toBeLessThanOrEqual(1);
  expect(record(late).maxcns).toBe(alone);
});
