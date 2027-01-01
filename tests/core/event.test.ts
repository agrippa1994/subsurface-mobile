// AI-generated (Claude)
// event.ts: the loops over the gas switches and dive modes of a dive. Upstream tests them only
// through what uses them.

import { describe, expect, it } from 'vitest';

import {
  createEvent,
  DivemodeLoop,
  EventSeverity,
  GasmixLoop,
  getSeverity,
} from '../../modules/ssrf-core/src/core/event';
import { DiveMode, GASMIX_AIR, GASMIX_INVALID } from '../../modules/ssrf-core/src/core/gas';
import {
  Cylinder,
  CylinderUse,
  Dive,
  type DiveEvent,
  SampleEvent,
} from '../../modules/ssrf-core/src/core/model';

const INT_MAX = 2147483647;

function diveWith(uses: CylinderUse[], events: DiveEvent[]): Dive {
  const dive = new Dive();
  dive.cylinders = uses.map((cylinderUse, i) =>
    Object.assign(new Cylinder(), { cylinderUse, gasmix: { o2: 320 + 100 * i, he: 0 } }),
  );
  dive.dcs[0].events = events;
  return dive;
}

/** To the cylinder of that index, whose mix is as in diveWith(). */
function switchTo(time: number, index: number): DiveEvent {
  const ev = createEvent(time, SampleEvent.GASCHANGE, 0, 32 + 10 * index, 'gaschange');
  ev.gasIndex = index;
  return ev;
}

describe('createEvent', () => {
  it('reads the gas out of the value', () => {
    expect(createEvent(60, SampleEvent.GASCHANGE, 0, 50, 'gaschange')).toMatchObject({
      gasIndex: -1,
      gasMix: { o2: 500, he: 0 },
    });
    expect(createEvent(60, SampleEvent.GASCHANGE2, 2, 18 | (45 << 16), 'gaschange')).toMatchObject({
      gasIndex: 1,
      gasMix: { o2: 180, he: 450 },
    });
  });

  it.each([
    [0, EventSeverity.NONE],
    [1 << 2, EventSeverity.NONE],
    [2 << 2, EventSeverity.INFO],
    [3 << 2, EventSeverity.WARN],
    [4 << 2, EventSeverity.ALARM],
    [5 << 2, EventSeverity.NONE],
  ])('has with flags %d the severity %d', (flags, severity) => {
    expect(getSeverity(createEvent(0, 1, flags, 0, 'x'))).toBe(severity);
  });
});

describe('GasmixLoop', () => {
  it('starts with the first cylinder and ends with no gas', () => {
    const dive = diveWith([CylinderUse.OC_GAS, CylinderUse.OC_GAS], [switchTo(600, 1)]);
    const loop = new GasmixLoop(dive, dive.dcs[0]);
    expect(loop.hasNext()).toBe(true);
    expect(loop.next()).toEqual([{ o2: 320, he: 0 }, 0]);
    expect(loop.next()).toEqual([{ o2: 420, he: 0 }, 600]);
    expect(loop.hasNext()).toBe(false);
    expect(loop.next()).toEqual([GASMIX_INVALID, INT_MAX]);
  });

  it('takes a switch at the start as the first gas', () => {
    const dive = diveWith([CylinderUse.OC_GAS, CylinderUse.OC_GAS], [switchTo(1, 1)]);
    expect(new GasmixLoop(dive, dive.dcs[0]).nextCylinderIndex()).toEqual([1, 1]);
  });

  it('starts a CCR dive on the diluent', () => {
    const dive = diveWith([CylinderUse.OXYGEN, CylinderUse.DILUENT], []);
    dive.dcs[0].divemode = DiveMode.CCR;
    expect(new GasmixLoop(dive, dive.dcs[0]).nextCylinderIndex()).toEqual([1, 0]);
  });

  it('has air for a dive without cylinders', () => {
    const dive = diveWith([], []);
    const loop = new GasmixLoop(dive, dive.dcs[0]);
    expect(loop.at(1000)).toEqual([GASMIX_AIR, 0]);
  });

  it('finds the gas at a time', () => {
    const dive = diveWith(
      [CylinderUse.OC_GAS, CylinderUse.OC_GAS],
      [switchTo(600, 1), switchTo(900, 0)],
    );
    const loop = new GasmixLoop(dive, dive.dcs[0]);
    expect(loop.cylinderIndexAt(599)).toEqual([0, 0]);
    expect(loop.cylinderIndexAt(600)).toEqual([1, 600]);
    expect(loop.cylinderIndexAt(5000)).toEqual([0, 900]);
  });
});

describe('DivemodeLoop', () => {
  it('follows the changes', () => {
    const dive = diveWith(
      [],
      [createEvent(300, SampleEvent.BOOKMARK, 0, DiveMode.OC, 'modechange')],
    );
    dive.dcs[0].divemode = DiveMode.CCR;
    const loop = new DivemodeLoop(dive.dcs[0]);
    expect(loop.at(299)).toEqual([DiveMode.CCR, 0]);
    expect(loop.at(300)).toEqual([DiveMode.OC, 300]);
  });
});
