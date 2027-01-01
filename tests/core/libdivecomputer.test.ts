// AI-generated (Claude)
// Port of subsurface/tests/testlibdivecomputer.cpp, every case of it, and the cases
// upstream has no test for: what becomes of a whole dive (tests/core/download.test.ts has
// those that a simulated dive computer can send).

import { beforeEach, describe, expect, it } from 'vitest';

import { takeErrors } from '../../modules/ssrf-core/src/core/errors';
import { DiveMode } from '../../modules/ssrf-core/src/core/gas';
import {
  addDownloadedDive,
  cylinderUseFromTankUsage,
  DcSample,
  DcTankUsage,
  DeviceData,
  gasmixCylinders,
  libdcFixupCylinderPressures,
  matchTanksToGasmixes,
  readSamples,
  type DcDive,
} from '../../modules/ssrf-core/src/core/libdivecomputer';
import {
  Cylinder,
  CylinderUse,
  Dive,
  DiveComputer,
  DiveLog,
  SampleEvent,
  state,
} from '../../modules/ssrf-core/src/core/model';
import { prefs } from '../../modules/ssrf-core/src/core/prefs';
import { MAX_SENSORS } from '../../modules/ssrf-core/src/core/samples';

const { OC_GAS, DILUENT, NOT_USED } = CylinderUse;
const { OC, CCR } = DiveMode;
const { NONE, SIDEMOUNT, INCLUDED, EXCLUDED } = DcTankUsage;

describe('cylinderUseFromTankUsage', () => {
  it.each([
    ['shearwater sidemount promotes second tank', NOT_USED, SIDEMOUNT, OC, 1, 2, OC_GAS],
    ['garmin included promotes second tank', NOT_USED, INCLUDED, OC, 1, 2, OC_GAS],
    ['excluded tank stays unused', NOT_USED, EXCLUDED, OC, 1, 2, NOT_USED],
    ['excluded overrides gasmix derived use', OC_GAS, EXCLUDED, OC, 1, 2, NOT_USED],
    ['single excluded tank is demoted', OC_GAS, EXCLUDED, OC, 1, 1, NOT_USED],
    ['excluded diluent on ccr is demoted', DILUENT, EXCLUDED, CCR, 2, 2, NOT_USED],
    ['no promotion on ccr sidemount', NOT_USED, SIDEMOUNT, CCR, 1, 2, NOT_USED],
    ['no promotion on ccr included', DILUENT, INCLUDED, CCR, 1, 2, DILUENT],
    ['no promotion with two gas mixes', NOT_USED, SIDEMOUNT, OC, 2, 2, NOT_USED],
    ['no promotion with three tanks', NOT_USED, SIDEMOUNT, OC, 1, 3, NOT_USED],
    ['no promotion with one tank', NOT_USED, INCLUDED, OC, 1, 1, NOT_USED],
    ['unflagged tank stays unused', NOT_USED, NONE, OC, 1, 2, NOT_USED],
    ['unflagged tank keeps gasmix derived use', OC_GAS, NONE, OC, 1, 2, OC_GAS],
    ['sidemount never overrides gasmix derived use', OC_GAS, SIDEMOUNT, OC, 1, 2, OC_GAS],
    ['included never overrides gasmix derived use', DILUENT, INCLUDED, OC, 1, 2, DILUENT],
  ])('%s', (_name, current, usage, divemode, ngases, ntanks, expected) => {
    expect(cylinderUseFromTankUsage(current, usage, divemode, ngases, ntanks)).toBe(expected);
  });
});

// The gas mix each tank is linked to (-1 for none), then gasmix/tank of each cylinder, and
// then the cylinder of each gas mix.
describe('matchTanksToGasmixes', () => {
  it.each([
    ['no tanks', [], 2, '0/-1 1/-1', [0, 1]],
    ['no links, more tanks than gas mixes', [-1, -1, -1], 2, '0/0 1/1 -1/2', [0, 1]],
    ['no links, more gas mixes than tanks', [-1], 3, '0/0 1/-1 2/-1', [0, 1, 2]],
    ['each tank on the gas mix at its index', [0, 1], 3, '0/0 1/1 2/-1', [0, 1, 2]],
    ["link to a gas mix that doesn't exist", [5, -1], 2, '0/0 1/1', [0, 1]],
    ['sidemount pair and two stages', [2, 2, 1, 0], 3, '2/0 2/1 1/2 0/3', [3, 2, 0]],
    ['sidemount pair on the first gas mix', [0, 0], 2, '0/0 0/1 1/-1', [0, 2]],
    ['all tanks on one gas mix', [1, 1, 1], 2, '1/0 1/1 1/2 0/-1', [3, 0]],
    ['tank without a link among links', [2, -1], 3, '2/0 -1/1 0/-1 1/-1', [2, 3, 0]],
    ["link to a gas mix that doesn't exist among links", [1, 7], 2, '1/0 -1/1 0/-1', [2, 0]],
  ])('%s', (_name, tanks, ngases, expected, cylinders) => {
    const sources = matchTanksToGasmixes(tanks, ngases);
    expect(sources.map(({ gasmix, tank }) => `${gasmix}/${tank}`).join(' ')).toBe(expected);
    expect(gasmixCylinders(sources, ngases)).toEqual(cylinders);
  });

  it('a gas change goes to a used cylinder if there is one', () => {
    const sources = [
      { gasmix: 0, tank: 0 },
      { gasmix: 0, tank: 1 },
      { gasmix: 1, tank: -1 },
    ];
    expect(gasmixCylinders(sources, 2)).toEqual([0, 2]);
    expect(gasmixCylinders(sources, 2, [false, true, true])).toEqual([1, 2]);
    expect(gasmixCylinders(sources, 2, [false, false, true])).toEqual([0, 2]);
    expect(gasmixCylinders(sources, 2, [true, true, false])).toEqual([0, 2]);
  });
});

// The readings are depth:pressure pairs, in m and bar, from the sensor of the given cylinder.
describe('libdcFixupCylinderPressures', () => {
  const STAGE = '0:50 5:48 20:47 21:207 21:206 20:180 0:178';
  it.each([
    ["the samples replace the backend's", '0:210 10:205 20:190 0:180', 0, true, 210, 180, 0, 0],
    ['kept without clearing', '0:210 10:205 20:190 0:180', 0, false, 210, 180, 210, 180],
    ['stage valve closed until the gas switch', STAGE, 0, true, 50, 178, 206, 0],
    ['stage, end pressure kept without clearing', STAGE, 0, false, 50, 178, 206, 178],
    ['higher start kept without clearing', STAGE, 0, false, 210, 178, 210, 178],
    [
      'stage on the second cylinder',
      '0:50 5:48 20:47 21:207 21:207 20:180',
      1,
      true,
      50,
      180,
      207,
      0,
    ],
    ["higher at the surface doesn't count", '0:215 10:204 20:190 0:185', 0, true, 0, 0, 0, 0],
    ['exactly 10 bar above the first', '10:190 20:200 20:200 20:195', 0, true, 0, 0, 0, 0],
    ['more than 10 bar above the first', '10:190 20:201 20:201 20:195', 0, true, 0, 0, 201, 0],
    ["a single high reading doesn't count", '10:190 20:250 20:189 20:185', 0, true, 0, 0, 0, 0],
    ['only readings at the surface', '0:200 0:150', 0, true, 200, 150, 0, 0],
    ["no readings keeps the backend's", '', 0, true, 200, 50, 200, 50],
  ])('%s', (_name, readings, sensor, clear, start, end, expectedStart, expectedEnd) => {
    const dive = new Dive();
    dive.cylinders = [new Cylinder(), new Cylinder()];
    // The other one, without readings, keeps the pressures of the backend.
    const other = dive.cylinders[1 - sensor];
    other.start = 123000;
    other.end = 45000;
    dive.cylinders[sensor].start = start * 1000;
    dive.cylinders[sensor].end = end * 1000;
    const { samples } = dive.dcs[0];
    for (const reading of readings.split(' ').filter(Boolean)) {
      const [depth, pressure] = reading.split(':').map(Number);
      const at = samples.append();
      samples.time.set(at, at * 60);
      samples.depth.set(at, depth * 1000);
      // Of no cylinder, so that those of the cylinder are in a later slot.
      samples.addPressure(at, 7, 300000);
      samples.addPressure(at, sensor, pressure * 1000);
    }

    const before = samples.slice();
    libdcFixupCylinderPressures(dive, clear);
    expect(samples.length).toBe(before.length);
    for (let n = 0; n < samples.length; n += 1) {
      for (let j = 0; j < MAX_SENSORS; j += 1) {
        expect(samples.sensor[j].get(n)).toBe(before.sensor[j].get(n));
        expect(samples.pressure[j].get(n)).toBe(before.pressure[j].get(n));
      }
    }
    expect(dive.cylinders[sensor].start).toBe(expectedStart * 1000);
    expect(dive.cylinders[sensor].end).toBe(expectedEnd * 1000);
    expect(other.start).toBe(123000);
    expect(other.end).toBe(45000);
  });
});

const time = (seconds: number) => [DcSample.TIME, seconds * 1000];
const depth = (metres: number) => [DcSample.DEPTH, metres];
const rbt = (minutes: number) => [DcSample.RBT, minutes];
const pressure = (tank: number, bar: number) => [DcSample.PRESSURE, tank, bar];
const gasmix = (index: number) => [DcSample.GASMIX, index];
const event = (type: number, name = -1) => [DcSample.EVENT, type, 0, 0, 0, name];

describe('readSamples', () => {
  // A record without a depth, e.g. for an event, keeps the TTS and RBT of the one before.
  it('event samples keep TTS and RBT', () => {
    const ndl = (tts: number) => [DcSample.DECO, 0, 30 * 60, 0, tts];
    const dc = new DiveComputer();
    readSamples(
      dc,
      [
        [time(0), depth(10), ndl(180), rbt(40)],
        [time(5), event(SampleEvent.BOOKMARK)],
        [time(8), pressure(0, 190)],
        [time(10), rbt(38), depth(12), ndl(240)],
        [time(15), ndl(300)],
        [time(20), depth(12)],
        [time(25), event(SampleEvent.BOOKMARK)],
        [time(30), depth(11), ndl(120), rbt(30)],
        [time(35), rbt(0)],
        [time(40), ndl(0)],
        [time(45), [DcSample.TTS, 0]],
      ].flat(2),
      [],
      [],
    );
    const { samples } = dc;
    const rows = Array.from({ length: samples.length }, (_, i) =>
      [samples.time, samples.depth, samples.tts, samples.rbt].map((c) => c.get(i)).join(':'),
    );
    expect(rows).toEqual([
      '0:10000:180:2400',
      '5:-1:180:2400',
      '8:-1:180:2400',
      '10:12000:240:2280', // the RBT before the depth
      '15:-1:300:2280', // its own TTS, no RBT
      '20:12000:0:0', // a regular sample without either
      '25:-1:0:0',
      '30:11000:120:1800',
      '35:-1:120:0', // an RBT of zero
      '40:-1:120:0', // an NDL without TTS
      '45:-1:0:0', // a TTS of zero
    ]);
    expect(samples.pressure[0].get(2)).toBe(190000);
    expect(dc.events).toHaveLength(2);
  });

  it('carries the deco state, pO2, CNS, heart rate and heading on', () => {
    const dc = new DiveComputer();
    readSamples(
      dc,
      [
        [time(0), depth(30), [DcSample.DECO, 2, 120, 6, 0], [DcSample.SETPOINT, 1.3]],
        [time(10), depth(30), [DcSample.CNS, 0.123], [DcSample.HEARTBEAT, 80]],
        [time(20), depth(29), [DcSample.BEARING, 359]],
        [time(30), depth(5), [DcSample.DECO, 0, 600, 0, 0]],
        [time(40), depth(4)],
      ].flat(2),
      [],
      [],
    );
    const s = dc.samples;
    const of = (column: { get(i: number): number }) => [0, 1, 2, 3, 4].map((i) => column.get(i));
    expect(of(s.inDeco)).toEqual([1, 1, 1, 0, 0]);
    expect(of(s.stopdepth)).toEqual([6000, 6000, 6000, 0, 0]);
    expect(of(s.stoptime)).toEqual([120, 120, 120, 0, 0]);
    expect(of(s.ndl)).toEqual([-1, 0, 0, 600, 600]);
    expect(of(s.setpoint)).toEqual([1300, 1300, 1300, 1300, 1300]);
    expect(of(s.cns)).toEqual([0, 12, 12, 12, 12]);
    expect(of(s.heartbeat)).toEqual([0, 80, 80, 80, 80]);
    expect(of(s.bearing)).toEqual([-1, -1, 359, 359, 359]);
  });

  it('puts the O2 sensors and the pO2 of the computer in their places', () => {
    const dc = new DiveComputer();
    const ppo2 = (sensor: number, bar: number) => [DcSample.PPO2, sensor, bar];
    takeErrors();
    readSamples(
      dc,
      [time(0), ppo2(-1, 1.21), ppo2(0, 1.2), ppo2(2, 1.25), ppo2(6, 1)].flat(),
      [],
      [],
    );
    expect(dc.samples.o2sensor.map((c) => c.get(0))).toEqual([1200, 0, 1250, 0, 0, 0, 1210]);
    expect(dc.noO2sensors).toBe(3);
    expect(takeErrors()).toEqual(['7 is more o2 sensors than we can handle']);
  });

  it('names the events, and maps a gas change to the cylinder of the gas mix', () => {
    const dc = new DiveComputer();
    readSamples(
      dc,
      [
        [time(0), gasmix(1), gasmix(-1)],
        [time(10), event(SampleEvent.STRING, 0), event(SampleEvent.PO2), event(99)],
        [time(20), gasmix(0)],
      ].flat(2),
      ['Battery low'],
      [2, 0],
    );
    expect(dc.events.map((ev) => [ev.time, ev.name, ev.gasIndex])).toEqual([
      [0, 'gaschange', 0],
      [10, 'Battery low', -1],
      [10, 'invalid event number', -1],
      [10, 'pO₂', -1],
      [20, 'gaschange', 2],
    ]);
  });
});

describe('a whole dive', () => {
  beforeEach(() => {
    state.log = new DiveLog();
    prefs.defaultCylinder = '';
    prefs.guessTankGasmixes = false;
    takeErrors();
  });

  const PROFILE = [
    time(0),
    depth(0),
    time(60),
    depth(20),
    time(1200),
    depth(18),
    time(1300),
    depth(0),
  ];

  const dcDive = (fields: Partial<DcDive>): DcDive => ({
    fingerprint: '01020304',
    datetime: [2026, 5, 17, 10, 30, 0, null],
    gases: [],
    tanks: [],
    strings: [],
    samples: PROFILE.flat(),
    eventNames: [],
    ...fields,
  });

  const device = (force = false) =>
    new DeviceData('Shearwater', 'Perdix 2', { force, serial: 4711, firmware: 99 });

  function read(fields: Partial<DcDive>, data = device()): Dive {
    expect(addDownloadedDive(data, dcDive(fields), () => {})).toBe(true);
    expect(data.log.dives).toHaveLength(1);
    return data.log.dives[0];
  }

  it('takes over the header', () => {
    const dive = read({
      datetime: [2026, 5, 17, 10, 30, 5, -7200],
      divetime: 1300,
      maxdepth: 20.04,
      temperatureSurface: 28.5,
      temperatureMaximum: 27,
      temperatureMinimum: 21.5,
      salinity: [0, 0],
      atmospheric: 1.005,
      divemode: 3,
    });
    const dc = dive.dcs[0];
    expect(new Date(dive.when * 1000).toISOString()).toBe('2026-05-17T10:30:05.000Z');
    expect(dc.model).toBe('Shearwater Perdix 2');
    expect(dc.airtemp).toBe(301650);
    expect(dc.watertemp).toBe(294650);
    expect(dc.salinity).toBe(10000);
    expect(dc.surfacePressure).toBe(1005);
    expect(dc.divemode).toBe(DiveMode.CCR);
    expect(dc.timezoneOffset).toBe(-7200);
    expect(dc.extraData).toEqual([{ key: 'Time offset from UTC [s]', value: '-7200' }]);
    // Without the strings, those of the devinfo event.
    expect(dc.serial).toBe('4711');
    expect(dc.fwVersion).toBe('99');
    expect(dc.deviceid).not.toBe(0);
  });

  it('prefers the strings over the fingerprint and the devinfo', () => {
    const dc = read({
      fingerprint: '',
      strings: [
        ['Dive ID', 'abc'],
        ['Serial', 'ABCD1234'],
        ['FW Version', '93'],
        ['Battery', '3.7 V'],
      ],
    }).dcs[0];
    // The first four bytes of the SHA1 of "abc", little endian.
    expect(dc.diveid).toBe(0x363e99a9);
    expect(dc.serial).toBe('ABCD1234');
    expect(dc.fwVersion).toBe('93');
    expect(dc.extraData.map(({ key }) => key)).toEqual(['Serial', 'FW Version', 'Battery']);
  });

  it('matches the tanks to their gas mixes', () => {
    const dive = read({
      divemode: 2,
      gases: [
        [0.5, 0, 0],
        [0.18, 0.45, 0],
      ],
      tanks: [
        [1, 1, 12, 232, 200, 50, 0],
        [0, 1, 11.1, 207, 180, 120, 0],
        [-1, 0, 0, 0, 0, 0, 3],
      ],
      samples: [...PROFILE.flat(), ...gasmix(0)],
    });
    expect(dive.cylinders.map((c) => [c.gasmix, c.size, c.start, c.end, c.cylinderUse])).toEqual([
      [{ o2: 180, he: 450 }, 12000, 200000, 50000, OC_GAS],
      [{ o2: 500, he: 0 }, 11100, 180000, 120000, OC_GAS],
      [{ o2: 180, he: 450 }, 0, 0, 0, NOT_USED],
    ]);
    expect(dive.dcs[0].events.at(-1)?.gasIndex).toBe(1);
  });

  it('guesses the gas mixes of the tanks if the preference asks for it', () => {
    prefs.guessTankGasmixes = true;
    const dive = read({
      divemode: 2,
      gases: [
        [0.32, 0, 3],
        [0.5, 0, 3],
      ],
      tanks: [
        [-1, 1, 7, 207, 200, 150, 0],
        [-1, 1, 12, 232, 200, 60, 0],
      ],
      samples: [
        [time(0), depth(0), gasmix(0), pressure(0, 200), pressure(1, 200)],
        [time(60), depth(20), pressure(0, 200), pressure(1, 190)],
        [time(1200), depth(18), pressure(0, 200), pressure(1, 60)],
        [time(1210), depth(6), gasmix(1), pressure(0, 200), pressure(1, 60)],
        [time(1500), depth(6), pressure(0, 150), pressure(1, 60)],
        [time(1600), depth(0), pressure(0, 150), pressure(1, 60)],
      ].flat(2),
    });
    expect(dive.cylinders.map((c) => c.gasmix.o2)).toEqual([500, 320]);
    expect(dive.dcs[0].extraData).toContainEqual({
      key: 'Tank gas mixes',
      value: 'guessed by Subsurface',
    });
  });

  it('puts right the imperial tanks of an EON Steel', () => {
    const data = new DeviceData('Suunto', 'EON Steel', {});
    const dive = read({ gases: [[0.21, 0, 0]], tanks: [[0, 2, 11.1, 206.7, 200, 50, 0]] }, data);
    expect(dive.cylinders[0].description).toBe('AL80');
    expect(dive.cylinders[0].workingpressure).toBe(206843);
  });

  it('shifts the pressures of a Uwatec that only says what was used', () => {
    const data = new DeviceData('Uwatec', 'Aladin', {});
    const dive = read({ gases: [[0.21, 0, 0]], tanks: [[0, 0, 0, 0, 120, 0, 0]] }, data);
    expect([dive.cylinders[0].start, dive.cylinders[0].end]).toEqual([150000, 30000]);
  });

  it('distrusts an impossible gas mix, and says so once', () => {
    const data = device();
    const dive = read(
      {
        gases: [
          [0.1, 0, 0],
          [0.9, 0.5, 0],
        ],
      },
      data,
    );
    expect(dive.cylinders.map((c) => [c.gasmix.o2, c.gasmix.he])).toEqual([
      [0, 0],
      [900, 0],
    ]);
    expect(takeErrors()).toEqual([
      'unlikely dive gas data from libdivecomputer: o2 = 0.100 he = 0.000',
    ]);
  });

  it('makes a dive site of where the dive was, the samples first', () => {
    const data = device();
    const dive = read(
      {
        location: [47.1234567, -122.5],
        samples: [
          ...time(0),
          ...[DcSample.LOCATION, 47.2, -122.6],
          ...PROFILE.flat(),
          ...[DcSample.LOCATION, 47.3, -122.7],
        ],
      },
      data,
    );
    expect(dive.diveSite?.location).toEqual({ lat: 47200000, lon: -122600000 });
    expect(dive.diveSite?.name).toBe('47.200000, -122.600000');
    expect(data.log.sites.filter((site) => site.dives.length > 0)).toHaveLength(1);
    expect(dive.dcs[0].extraData).toEqual([
      { key: 'Start location', value: '47.200000, -122.600000' },
      { key: 'End location', value: '47.300000, -122.700000' },
    ]);
  });

  it('takes the location of the header if the samples have none', () => {
    const dive = read({ location: [47.1234567, -122.5], strings: [['GPS1', '1.0, 2.0']] });
    expect(dive.diveSite?.location).toEqual({ lat: 47123457, lon: -122500000 });
    expect(dive.dcs[0].extraData).toContainEqual({
      key: 'Start location',
      value: '47.123457, -122.500000',
    });
  });

  it('reads a location out of a string, GPS1 above the others', () => {
    const dive = read({
      strings: [
        ['GPS2', '10.5, 20.25'],
        ['GPS1', '-33.5, 18.25'],
        ['GPS3', '1.0, 1.0'],
      ],
    });
    expect(dive.diveSite?.location).toEqual({ lat: -33500000, lon: 18250000 });
  });

  it('leaves out a dive that cannot be parsed and goes on', () => {
    const data = device();
    const site = { location: [1, 2] as [number, number] };
    const say = () => {};
    expect(addDownloadedDive(data, { fingerprint: '', parserError: 'Out of memory' }, say)).toBe(
      true,
    );
    expect(
      addDownloadedDive(data, dcDive({ ...site, failed: { divemode: 'Data format error' } }), say),
    ).toBe(true);
    expect(addDownloadedDive(data, dcDive({ failed: { samples: 'Timeout' } }), say)).toBe(true);
    expect(data.log.dives).toEqual([]);
    expect(data.log.sites.every((s) => s.dives.length === 0)).toBe(true);
    expect(takeErrors()).toEqual([
      'Dive 1: Unable to create parser for Shearwater Perdix 2: Out of memory',
      'Dive 2: Error obtaining dive mode',
      'Dive 2: Error parsing the header: Data format error',
      'Dive 3: Error parsing the samples: Timeout',
    ]);
    // Those do not say how far the download got either.
    expect(data.fingerprint).toBeNull();
  });

  it('stops at a dive the logbook has, by id or by time, unless forced', () => {
    const known = read({});
    state.log.dives.push(known);
    const said: string[] = [];
    const again = (fields: Partial<DcDive>, force = false) =>
      addDownloadedDive(device(force), dcDive(fields), (text) => said.push(text));
    expect(again({})).toBe(false);
    expect(said.at(-1)).toBe('Already downloaded dive at 2026-05-17 10:30');
    expect(again({ fingerprint: '05' })).toBe(false);
    expect(again({ fingerprint: '05', datetime: [2026, 5, 18, 10, 30, 0, null] })).toBe(true);
    expect(again({}, true)).toBe(true);
    // The same time on another computer is another record of the dive, which is wanted.
    const other = new DeviceData('Suunto', 'D5', {});
    expect(addDownloadedDive(other, dcDive({}), () => {})).toBe(true);
  });
});
