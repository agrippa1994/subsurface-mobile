// AI-generated (Claude)
// The Apple Health mapping and sync plan. Pure TypeScript: no HealthKit.
import { describe, expect, it } from 'vitest';

import type { Dive, DiveComputer, DiveSite, PlotEntry } from './index';
import { DiveMode, TaxonomyCategory } from './index';
import {
  diveIdentity,
  withSamples,
  gasName,
  healthDevice,
  healthDiveInfo,
  healthSamples,
  shouldSync,
  startInstantMs,
} from './health-sync';

const WHEN = 1_700_000_000; // 2023-11-14 22:13:20 wall clock

function computer(overrides: Partial<DiveComputer> = {}): DiveComputer {
  return {
    model: 'Shearwater Perdix 2',
    serial: '1234ABCD',
    fwVersion: '92',
    deviceId: 0x1234,
    diveId: 0,
    when: WHEN,
    durationSec: 2400,
    surfaceTimeSec: 3600,
    maxDepthMm: 20000,
    meanDepthMm: 12000,
    airTempMkelvin: 0,
    waterTempMkelvin: 0,
    surfacePressureMbar: 1013,
    divemode: DiveMode.OC,
    noO2sensors: 0,
    salinity: 0,
    timezoneOffset: 2147483647,
    sampleCount: 240,
    events: [],
    extraData: [],
    ...overrides,
  };
}

function dive(overrides: Partial<Dive> = {}): Dive {
  return {
    id: 1,
    number: 42,
    when: WHEN,
    durationSec: 2400,
    maxDepthMm: 20000,
    meanDepthMm: 12000,
    waterTempMkelvin: 291150,
    rating: 4,
    visibility: 3,
    siteUuid: 10,
    siteName: 'Blue Hole',
    tripId: 7,
    tripLocation: 'Dahab 2023',
    buddy: 'Alice, Bob',
    diveguide: 'Carol',
    suit: '5mm',
    tags: ['reef', 'boat'],
    cylinderDescriptions: [],
    mediaCount: 0,
    weightDescriptions: [],
    divemode: DiveMode.OC,
    dcModel: 'Shearwater Perdix 2',
    planned: false,
    invalid: false,
    notes: 'Nice reef.',
    wavesize: 0,
    current: 0,
    surge: 0,
    chill: 0,
    sac: 14500,
    otu: 12,
    cns: 8,
    maxcns: 9,
    salinity: 10300,
    userSalinity: 0,
    minTempMkelvin: 290150,
    maxTempMkelvin: 0,
    airTempMkelvin: 303150,
    surfacePressureMbar: 1013,
    totalWeightGrams: 6000,
    notrip: false,
    cylinders: [
      {
        description: 'AL80',
        sizeMl: 11100,
        workingPressureMbar: 207000,
        gasmix: {
          o2Permille: 320,
          hePermille: 0,
          o2EffectivePermille: 320,
          heEffectivePermille: 0,
        },
        startMbar: 200000,
        endMbar: 60000,
        sampleStartMbar: 0,
        sampleEndMbar: 0,
        depthMm: 0,
        manuallyAdded: false,
        gasUsedMl: 0,
        decoGasUsedMl: 0,
        use: 0,
        bestmixO2: false,
        bestmixHe: false,
        used: true,
      },
    ],
    weightsystems: [],
    dcs: [computer()],
    ...overrides,
  };
}

const site: DiveSite = {
  uuid: 10,
  name: 'Blue Hole',
  latUdeg: 28_571_900,
  lonUdeg: 34_537_500,
  hasGps: true,
  description: '',
  notes: '',
  diveCount: 1,
  taxonomy: [
    { category: TaxonomyCategory.Country, value: 'Egypt', origin: 0 },
    { category: TaxonomyCategory.AdminL1, value: 'South Sinai', origin: 0 },
  ],
};

function entry(sec: number, depthMm: number, extra: Partial<PlotEntry> = {}): PlotEntry {
  return { sec, depthMm, temperatureMkelvin: 0, heartbeat: 0, ...extra } as PlotEntry;
}

describe('which dives go to Health', () => {
  it('leaves out planned, invalid and empty dives', () => {
    expect(shouldSync(dive())).toBe(true);
    expect(shouldSync(dive({ planned: true }))).toBe(false);
    expect(shouldSync(dive({ invalid: true }))).toBe(false);
    expect(shouldSync(dive({ durationSec: 0 }))).toBe(false);
  });
});

describe('dive identity', () => {
  it('survives reversed process ids, time corrections and removal of a collision', () => {
    const make = (id: number, diveId: number, when = WHEN) =>
      diveIdentity(dive({ id, when, dcs: [computer({ diveId })] }));
    expect(make(1, 123)).not.toBe(make(2, 456));
    expect(make(2, 123, WHEN + 3600)).toBe(make(1, 123));
    expect(make(1, 456)).toBe(make(2, 456));
  });

  it('does not invent an ordering for ambiguous manual dives', () => {
    expect(diveIdentity(dive({ id: 1 }))).toBe(diveIdentity(dive({ id: 2 })));
  });

  it('detects changed readings even at the same sample count', () => {
    const info = healthDiveInfo(dive(), 'key', undefined, []);
    const hash = (value: number) =>
      withSamples(info, {
        depth: [],
        waterTemperature: [],
        heartRate: [{ sec: 60, value }],
      }).hash;
    expect(hash(100)).not.toBe(hash(101));
  });
});

describe('start instant', () => {
  it('uses the zone the computer reported', () => {
    expect(startInstantMs(WHEN, 7200)).toBe((WHEN - 7200) * 1000);
  });

  it('reads the wall clock in the phone zone otherwise (UTC under test)', () => {
    expect(startInstantMs(WHEN, null)).toBe(WHEN * 1000);
  });
});

describe('gas names', () => {
  it('names the usual gases', () => {
    expect(gasName(0, 0)).toBe('Air');
    expect(gasName(209, 0)).toBe('Air');
    expect(gasName(320, 0)).toBe('EAN32');
    expect(gasName(1000, 0)).toBe('Oxygen');
    expect(gasName(180, 450)).toBe('Trimix 18/45');
  });
});

describe('the dive computer as a device', () => {
  it('splits the maker off the model', () => {
    expect(healthDevice(dive(), ['Suunto', 'Shearwater'])).toEqual({
      name: 'Shearwater Perdix 2',
      manufacturer: 'Shearwater',
      model: 'Perdix 2',
      firmware: '92',
      serial: '1234ABCD',
    });
  });

  it('keeps the whole model when the maker is unknown', () => {
    expect(healthDevice(dive(), [])?.manufacturer).toBeNull();
    expect(healthDevice(dive(), [])?.model).toBe('Shearwater Perdix 2');
  });

  it('has none for a manually added dive', () => {
    expect(
      healthDevice(dive({ dcs: [computer({ model: 'manually added dive' })] }), []),
    ).toBeNull();
    expect(healthDevice(dive({ dcs: [] }), [])).toBeNull();
  });
});

describe('dive info', () => {
  const info = healthDiveInfo(dive(), 'subsurface:1', site, ['Shearwater']);

  it('carries the log entry as metadata', () => {
    expect(info.metadata).toMatchObject({
      SubsurfaceDiveNumber: 42,
      SubsurfaceDiveSite: 'Blue Hole',
      SubsurfaceDiveSiteRegion: 'Egypt, South Sinai',
      SubsurfaceTrip: 'Dahab 2023',
      SubsurfaceBuddy: 'Alice, Bob',
      SubsurfaceDiveGuide: 'Carol',
      SubsurfaceSuit: '5mm',
      SubsurfaceTags: 'reef, boat',
      SubsurfaceNotes: 'Nice reef.',
      SubsurfaceRating: 4,
      SubsurfaceGas: 'EAN32 AL80 200-60 bar',
      SubsurfaceCNS: 9,
      SubsurfaceOTU: 12,
      SubsurfaceDiveMode: 'Open circuit',
    });
    expect(info.quantities).toContainEqual({ key: 'SubsurfaceMaximumDepth', value: 20, unit: 'm' });
    expect(info.quantities).toContainEqual({
      key: 'SubsurfaceMinimumWaterTemperature',
      value: 17,
      unit: 'degC',
    });
    expect(info.quantities).toContainEqual({ key: 'SubsurfaceSAC', value: 14.5, unit: 'L/min' });
  });

  it('maps salinity, air temperature, location and span', () => {
    expect(info.salinity).toBe('salt');
    expect(info.airTempC).toBe(30);
    expect(info.location).toEqual({ latitude: 28.5719, longitude: 34.5375 });
    expect(info.endMs - info.startMs).toBe(2400 * 1000);
    expect(healthDiveInfo(dive({ salinity: 10000 }), 'k', site, []).salinity).toBe('fresh');
    expect(healthDiveInfo(dive({ salinity: 0 }), 'k', site, []).salinity).toBeNull();
  });

  it('has no route for a site without GPS', () => {
    expect(healthDiveInfo(dive(), 'k', { ...site, hasGps: false }, []).location).toBeNull();
  });

  it('marks gas switches and bookmarks, not hidden events', () => {
    const withEvents = dive({
      dcs: [
        computer({
          events: [
            {
              timeSec: 600,
              type: 25,
              flags: 0,
              value: 50,
              name: 'gaschange',
              hidden: false,
              severity: 0,
              gasmix: {
                o2Permille: 500,
                hePermille: 0,
                o2EffectivePermille: 500,
                heEffectivePermille: 0,
              },
            },
            {
              timeSec: 700,
              type: 8,
              flags: 0,
              value: 0,
              name: 'bookmark',
              hidden: false,
              severity: 0,
            },
            {
              timeSec: 800,
              type: 8,
              flags: 0,
              value: 0,
              name: 'surface',
              hidden: true,
              severity: 0,
            },
          ],
        }),
      ],
    });
    expect(healthDiveInfo(withEvents, 'k', site, []).events).toEqual([
      { sec: 600, name: 'gaschange: EAN50' },
      { sec: 700, name: 'bookmark' },
    ]);
  });

  it('hashes what is written, so only a real change rewrites the dive', () => {
    const again = healthDiveInfo(dive({ id: 99, tripId: 3 }), 'subsurface:1', site, ['Shearwater']);
    expect(again.hash).toBe(info.hash);
    const edited = healthDiveInfo(dive({ buddy: 'Dave' }), 'subsurface:1', site, ['Shearwater']);
    expect(edited.hash).not.toBe(info.hash);
    const moved = healthDiveInfo(dive(), 'subsurface:1', { ...site, latUdeg: 1 }, ['Shearwater']);
    expect(moved.hash).not.toBe(info.hash);
  });
});

describe('samples', () => {
  it('drops the plot padding and thins depth, keeping the deepest point', () => {
    const entries = [
      entry(-10, 0),
      ...Array.from({ length: 61 }, (_, i) => entry(i, i === 33 ? 21000 : 10000)),
      entry(70, 0),
    ];
    const { depth } = healthSamples(entries, 60);
    expect(depth[0]).toEqual({ sec: 0, value: 10 });
    expect(depth.at(-1)).toEqual({ sec: 60, value: 10 });
    expect(depth).toContainEqual({ sec: 33, value: 21 });
    expect(depth.every((point) => point.sec >= 0 && point.sec <= 60)).toBe(true);
    expect(depth.length).toBeLessThan(20);
  });

  it('keeps temperatures where they change and heart rate where recorded', () => {
    const entries = [
      entry(0, 0, { temperatureMkelvin: 293150, heartbeat: 80 }),
      entry(10, 5000, { temperatureMkelvin: 293150 }),
      entry(20, 9000, { temperatureMkelvin: 291150, heartbeat: 90 }),
      entry(30, 0, { temperatureMkelvin: 291150 }),
    ];
    const { waterTemperature, heartRate } = healthSamples(entries, 30);
    expect(waterTemperature).toEqual([
      { sec: 0, value: 20 },
      { sec: 20, value: 18 },
      { sec: 30, value: 18 },
    ]);
    expect(heartRate).toEqual([
      { sec: 0, value: 80 },
      { sec: 20, value: 90 },
    ]);
  });
});
