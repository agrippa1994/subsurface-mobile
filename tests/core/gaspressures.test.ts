// AI-generated (Claude)
// core/gaspressures.cpp and core/po2.cpp. Upstream has no test of its own for either; these
// are worked out by hand from a dive at a constant depth, where the pressure falls evenly.

import { beforeEach, describe, expect, it } from 'vitest';

import { addEvent, prepareSample } from '../../modules/ssrf-core/src/core/divecomputer';
import { DiveMode } from '../../modules/ssrf-core/src/core/gas';
import {
  Cylinder,
  CylinderUse,
  Dive,
  DiveComputer,
  SampleEvent,
} from '../../modules/ssrf-core/src/core/model';
import { CcrPo2Loop } from '../../modules/ssrf-core/src/core/po2';
import { createPlotInfoNew, type PlotInfo } from '../../modules/ssrf-core/src/core/profile';

function cylinder(start: number, end: number, use = CylinderUse.OC_GAS, o2 = 0): Cylinder {
  const cyl = new Cylinder();
  Object.assign(cyl, { size: 10000, start, end, cylinderUse: use, gasmix: { o2, he: 0 } });
  return cyl;
}

describe('pressures between the readings', () => {
  let dive: Dive;
  let dc: DiveComputer;
  let pi: PlotInfo;

  /** Ten minutes at 20 m, a sample every 10 s, with a pressure where `pressureAt` has one. */
  function dived(pressureAt: (time: number) => number = () => 0): void {
    for (let time = 0; time <= 600; time += 10) {
      const i = prepareSample(dc);
      dc.samples.time.set(i, time);
      dc.samples.depth.set(i, 20000);
      if (pressureAt(time)) {
        dc.samples.sensor[0].set(i, 7);
        dc.samples.pressure[0].set(i, pressureAt(time));
      }
    }
    pi = createPlotInfoNew(dive, dc, null, { dives: [] });
  }

  /** Of a cylinder at a time. */
  function at(time: number, cyl = 0): { sensor: number; interpolated: number } {
    const point = pi.sec.indexOf(time, 2);
    const index = cyl + point * pi.nrCylinders;
    return { sensor: pi.sensorPressure[index], interpolated: pi.interpolatedPressure[index] };
  }

  /** Within half a bar: the last point of the plot is a second after the end of the dive. */
  const expectAbout = (pressure: number, expected: number): void =>
    expect(Math.abs(pressure - expected)).toBeLessThan(500);

  beforeEach(() => {
    dive = new Dive();
    dive.when = 1000000000;
    dc = dive.dcs[0];
    dc.model = 'test dc';
  });

  it('spreads start and end over the dive', () => {
    dive.cylinders = [cylinder(200000, 80000)];
    dived();
    // The start and the end go to the points before and after the dive.
    expect(pi.sensorPressure[0]).toBe(200000);
    expect(pi.sensorPressure[pi.nr - 1]).toBe(80000);
    expect(at(300).sensor).toBe(0);
    expectAbout(at(300).interpolated, 140000);
    expectAbout(at(450).interpolated, 110000);
  });

  it('keeps what a sensor says and fills the gaps', () => {
    dive.cylinders = [cylinder(200000, 80000)];
    dc.tankSensorMappings = [{ sensorId: 7, cylinderIndex: 0 }];
    dived((time) => (time <= 200 || time >= 400 ? 200000 - time * 200 : 0));
    expect(at(200)).toEqual({ sensor: 160000, interpolated: 0 });
    expect(at(300)).toEqual({ sensor: 0, interpolated: 140000 });
    expect(at(400)).toEqual({ sensor: 120000, interpolated: 0 });
  });

  it('gives each cylinder the time it was breathed', () => {
    dive.cylinders = [cylinder(200000, 100000), cylinder(210000, 190000, CylinderUse.OC_GAS, 500)];
    const change = addEvent(dc, 300, SampleEvent.GASCHANGE2, 2, 50, 'gaschange');
    expect(change.gasIndex).toBe(1);
    addEvent(dc, 0, SampleEvent.GASCHANGE2, 1, 21, 'gaschange');
    dived();
    expectAbout(at(150, 0).interpolated, 150000);
    expect(at(450, 0)).toEqual({ sensor: 0, interpolated: 0 });
    expect(at(150, 1)).toEqual({ sensor: 0, interpolated: 0 });
    expectAbout(at(450, 1).interpolated, 200000);
  });

  it('calculates the SAC from them', () => {
    dive.cylinders = [cylinder(200000, 100000)];
    dived();
    // 10 l times 100 bar in ten minutes at 3 bar, a tenth less because air does not compress
    // as an ideal gas does between 200 and 100 bar.
    expect(pi.sac[pi.sec.indexOf(300, 2)] / 30000).toBeCloseTo(1, 1);
  });

  it('leaves a cylinder alone that has no pressure', () => {
    dive.cylinders = [cylinder(0, 0)];
    dived();
    expect(pi.sensorPressure.every((pressure) => pressure === 0)).toBe(true);
    expect(pi.interpolatedPressure.every((pressure) => pressure === 0)).toBe(true);
  });
});

describe('the pO2 of a rebreather', () => {
  const loop = (divemode: DiveMode, sensors: number): CcrPo2Loop => {
    const dc = new DiveComputer();
    dc.divemode = divemode;
    dc.noO2sensors = sensors;
    return new CcrPo2Loop(dc);
  };

  it('uses sensors for CCR, and for PSCR if it has any', () => {
    expect(loop(DiveMode.OC, 3).usesSensors()).toBe(false);
    expect(loop(DiveMode.CCR, 0).usesSensors()).toBe(true);
    expect(loop(DiveMode.PSCR, 0).usesSensors()).toBe(false);
    expect(loop(DiveMode.PSCR, 1).usesSensors()).toBe(true);
  });

  it('votes out a sensor that is off by more than 20%', () => {
    const ccr = loop(DiveMode.CCR, 3);
    expect(ccr.next([1000, 1010, 1020, 0, 0, 0], 1300, 5000)).toBe(1010);
    expect(ccr.next([1000, 1010, 1600, 0, 0, 0], 1300, 5000)).toBe(1005);
    expect(ccr.next([1000, 300, 1010, 0, 0, 0], 1300, 5000)).toBe(1005);
    // Two sensors cannot outvote each other.
    expect(loop(DiveMode.CCR, 2).next([1000, 1600, 0, 0, 0, 0], 1300, 5000)).toBe(1300);
  });

  it('carries a reading forward, falls back, and ends at the ambient pressure', () => {
    const ccr = loop(DiveMode.CCR, 1);
    expect(ccr.next([0, 0, 0, 0, 0, 0], 1300, 5000)).toBe(1300);
    expect(ccr.next([1200, 0, 0, 0, 0, 0], 1300, 5000)).toBe(1200);
    const silent = [0, 0, 0, 0, 0, 0];
    expect(ccr.next(silent, 1300, 5000)).toBe(1200);
    expect(silent[0]).toBe(1200);
    expect(ccr.next([0, 0, 0, 0, 0, 0], 1300, 1100)).toBe(1100);
  });
});
