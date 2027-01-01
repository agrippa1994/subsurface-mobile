// AI-generated (Claude)
// stats/statsvariables.cpp: where the bins begin and end, and what is made of the values in
// them. Upstream has no test of it, so the expectations are read off the C++ code.
// ../stats-chart.test.ts holds whole charts against the values of a real log.

import { afterEach, describe, expect, it } from 'vitest';

import { DiveMode } from '../../modules/ssrf-core/src/core/gas';
import {
  Cylinder,
  Dive,
  DiveComputer,
  DiveLog,
  DiveSite,
  DiveTrip,
  state,
  WeightSystem,
} from '../../modules/ssrf-core/src/core/model';
import { IMPERIAL_UNITS, prefs, SI_UNITS } from '../../modules/ssrf-core/src/core/prefs';
import {
  applyOperations,
  binned,
  quartilesOf,
  scatterOf,
  valuesOf,
} from '../../modules/ssrf-core/src/core/stats/aggregate';
import { ndlDecoMinutes } from '../../modules/ssrf-core/src/core/stats/ndl-deco';
import { setMonthNames } from '../../modules/ssrf-core/src/core/stats/stats-helpers';
import { statsVariables } from '../../modules/ssrf-core/src/core/stats/statsvariables';

const NOON = (text: string) => Date.parse(`${text}T12:00:00Z`) / 1000;

const dive = (fields: Partial<Dive> = {}): Dive => Object.assign(new Dive(), fields);

const variable = (name: string) => statsVariables.find((v) => v.name === name)!;

function binner(variableName: string, name?: string) {
  const binners = variable(variableName).binners();
  const found = name === undefined ? binners[0] : binners.find((b) => b.name === name);
  if (!found) throw new Error(`${variableName} has no ${name}: ${binners.map((b) => b.name)}`);
  return found;
}

/** The labels of the bins with how many dives are in each. */
function bins(variableName: string, name: string | undefined, dives: Dive[], fillEmpty = false) {
  const by = binner(variableName, name);
  return by.binDives(dives, fillEmpty).map(({ bin, value }) => [by.format(bin), value.length]);
}

function cylinder(o2: number, he = 0, description = ''): Cylinder {
  return Object.assign(new Cylinder(), { gasmix: { o2, he }, description });
}

type Sample = { time: number; ndl?: number; inDeco?: boolean };

function computer(samples: Sample[], fields: Partial<DiveComputer> = {}): DiveComputer {
  const dc = Object.assign(new DiveComputer(), fields);
  for (const { time, ndl = -1, inDeco = false } of samples) {
    const index = dc.samples.append();
    dc.samples.time.set(index, time);
    dc.samples.ndl.set(index, ndl);
    dc.samples.inDeco.set(index, inDeco ? 1 : 0);
  }
  return dc;
}

afterEach(() => {
  prefs.units = { ...SI_UNITS };
  state.log = new DiveLog();
  setMonthNames([]);
});

describe('the variables', () => {
  it('has the 29 of the desktop, each with a binner', () => {
    expect(statsVariables).toHaveLength(29);
    for (const v of statsVariables) expect(v.binners().length).toBeGreaterThan(0);
    expect(statsVariables.filter((v) => v.type === 'continuous').map((v) => v.name)).toEqual([
      'Date',
    ]);
    // Only numbers can be averaged.
    for (const v of statsVariables) expect(v.operations.length > 0).toBe(v.type === 'numeric');
  });

  it('follows the units', () => {
    const units = () =>
      ['Max. Depth', 'SAC', 'Air temperature', 'Weight'].map((name) => {
        const v = variable(name);
        return [v.unitSymbol(), v.decimals(), v.binners().map((b) => b.name)];
      });
    expect(units()).toEqual([
      ['m', 1, ['in 5 m steps', 'in 10 m steps', 'in 20 m steps']],
      ['ℓ/min', 0, ['in 2 ℓ/min steps', 'in 5 ℓ/min steps', 'in 10 ℓ/min steps']],
      ['°C', 1, ['in 2 °C steps', 'in 5 °C steps', 'in 10 °C steps', 'in 20 °C steps']],
      ['kg', 1, ['in 1 kg steps', 'in 2 kg steps', 'in 5 kg steps', 'in 10 kg steps']],
    ]);
    prefs.units = { ...IMPERIAL_UNITS };
    expect(units()).toEqual([
      ['ft', 1, ['in 15 ft steps', 'in 30 ft steps', 'in 60 ft steps']],
      [
        'cuft/min',
        2,
        [
          'in 0.10 cuft/min steps',
          'in 0.20 cuft/min steps',
          'in 0.40 cuft/min steps',
          'in 0.80 cuft/min steps',
        ],
      ],
      ['°F', 1, ['in 2 °F steps', 'in 5 °F steps', 'in 10 °F steps', 'in 20 °F steps']],
      ['lbs', 1, ['in 2 lbs steps', 'in 4 lbs steps', 'in 10 lbs steps', 'in 20 lbs steps']],
    ]);
  });
});

describe('bins of numbers', () => {
  it('puts a depth on the edge into the deeper bin', () => {
    const dives = [9999, 10000, 19999, 20000].map((maxdepth) => dive({ maxdepth }));
    expect(bins('Max. Depth', 'in 10 m steps', dives)).toEqual([
      ['0–10', 1],
      ['10–20', 2],
      ['20–30', 1],
    ]);
    const by = binner('Max. Depth', 'in 10 m steps');
    expect(by.formatWithUnit(2)).toBe('20–30 m');
    expect([by.scale!.lowerBound(2), by.scale!.upperBound(2)]).toEqual([20, 30]);
    expect([by.scale!.formatLowerBound(2), by.scale!.formatUpperBound(2)]).toEqual(['20', '30']);
  });

  it('rounds to whole feet before it bins them', () => {
    prefs.units = { ...IMPERIAL_UNITS };
    // 29.4 ft and 29.6 ft
    const dives = [8961, 9022].map((maxdepth) => dive({ maxdepth }));
    expect(bins('Max. Depth', 'in 30 ft steps', dives)).toEqual([
      ['0–30', 1],
      ['30–60', 1],
    ]);
  });

  it('fills the empty bins between two others only if asked', () => {
    const dives = [1000, 21000].map((maxdepth) => dive({ maxdepth }));
    expect(bins('Max. Depth', 'in 5 m steps', dives)).toHaveLength(2);
    expect(bins('Max. Depth', 'in 5 m steps', dives, true)).toEqual([
      ['0–5', 1],
      ['5–10', 0],
      ['10–15', 0],
      ['15–20', 0],
      ['20–25', 1],
    ]);
  });

  it('bins the duration in minutes and in hours', () => {
    const dives = [299, 300, 3599, 3600].map((duration) => dive({ duration }));
    expect(bins('Duration', 'in 5 min steps', dives)).toEqual([
      ['0–5', 1],
      ['5–10', 1],
      ['55–60', 1],
      ['60–65', 1],
    ]);
    expect(bins('Duration', 'in hours', dives)).toEqual([
      ['0', 3],
      ['1', 1],
    ]);
    expect(binner('Duration', 'in hours').formatWithUnit(1)).toBe('1 h');
  });

  it('leaves out dives without a SAC, and keeps hundredths of a cubic foot whole', () => {
    const dives = [0, 9999, 10000, 14158].map((sac) => dive({ sac }));
    expect(bins('SAC', 'in 5 ℓ/min steps', dives)).toEqual([
      ['5–10', 1],
      ['10–15', 2],
    ]);
    prefs.units = { ...IMPERIAL_UNITS };
    // 0.353, 0.353 and 0.5 cuft/min
    expect(bins('SAC', 'in 0.10 cuft/min steps', dives)).toEqual([
      ['0.30–0.40', 2],
      ['0.50–0.60', 1],
    ]);
    const { scale } = binner('SAC', 'in 0.10 cuft/min steps');
    expect([scale!.lowerBound(3), scale!.formatLowerBound(3)]).toEqual([0.3, '0.30']);
  });

  it('cuts temperatures towards zero, so the bin around it is twice as wide', () => {
    const celsius = [-1.5, 1.5, 2.0, -2.0].map((c) =>
      dive({ watertemp: Math.round(273150 + c * 1000) }),
    );
    expect(bins('Water temperature', 'in 2 °C steps', [...celsius, dive()])).toEqual([
      ['-2–0', 1],
      ['0–2', 2],
      ['2–4', 1],
    ]);
    expect(Number.isNaN(variable('Water temperature').measure(dive()))).toBe(true);
  });

  it('adds up the weights, and has a bin for none', () => {
    const weightsystems = [new WeightSystem(1500, 'belt'), new WeightSystem(1500, 'ankle')];
    expect(bins('Weight', 'in 2 kg steps', [dive({ weightsystems }), dive()])).toEqual([
      ['0–2', 1],
      ['2–4', 1],
    ]);
  });

  it('counts dive numbers from 1', () => {
    const dives = [0, 1, 5, 6].map((number) => dive({ number }));
    expect(bins('Dive #', 'in 5 steps', dives)).toEqual([
      ['1–5', 2],
      ['6–10', 1],
    ]);
    expect(binner('Dive #').scale!.lowerBound(1)).toBe(6);
  });

  it('has larger steps for more than 1000 dives', () => {
    const names = () =>
      variable('Dive #')
        .binners()
        .map((b) => b.name);
    state.log.dives = new Array<Dive>(1000).fill(dive());
    expect(names()).toEqual(['in 5 steps', 'in 10 steps', 'in 20 steps', 'in 50 steps']);
    state.log.dives.push(dive());
    expect(names()).toEqual(['in 20 steps', 'in 50 steps', 'in 100 steps', 'in 200 steps']);
  });
});

describe('bins of dates', () => {
  const dives = ['2012-12-31', '2013-01-01', '2013-07-15'].map((d) => dive({ when: NOON(d) }));

  it('goes by year, quarter and month', () => {
    expect(bins('Date', 'Yearly', dives)).toEqual([
      ['2012', 1],
      ['2013', 2],
    ]);
    expect(bins('Date', 'Quarterly', dives, true)).toEqual([
      ['2012 Q4', 1],
      ['2013 Q1', 1],
      ['2013 Q2', 0],
      ['2013 Q3', 1],
    ]);
    expect(bins('Date', 'Monthly', dives)).toEqual([
      ['Dec 2012', 1],
      ['Jan 2013', 1],
      ['Jul 2013', 1],
    ]);
  });

  it('writes the year at the first tick of it, and prefers that', () => {
    const by = binner('Date', 'Quarterly');
    const ticks = by.binDives(dives, true).map(({ bin }) => bin as number);
    expect(ticks.map((bin) => by.scale!.formatLowerBound(bin))).toEqual(['Q4', '2013', 'Q2', 'Q3']);
    expect(ticks.map((bin) => by.scale!.preferBin(bin))).toEqual([false, true, false, false]);
    expect(by.scale!.formatUpperBound(ticks[3])).toBe('Q4');
  });

  it('starts a bin in days since 1970, one day before the first as upstream does', () => {
    const by = binner('Date', 'Monthly');
    const [december] = by.binDives(dives, false).map(({ bin }) => bin as number);
    expect(by.scale!.lowerBound(december)).toBe(NOON('2012-11-30') / 86400 - 0.5);
    expect(by.scale!.upperBound(december)).toBe(NOON('2012-12-31') / 86400 - 0.5);
  });

  it('does not stop in 2029', () => {
    const { scale } = binner('Date', 'Yearly');
    expect(scale!.upperBound(2030) - scale!.lowerBound(2030)).toBe(365);
  });

  it('takes the month names of the region', () => {
    setMonthNames(['Jän', '', ...new Array<string>(10).fill('x')]);
    const winter = ['2013-01-01', '2013-02-01'].map((d) => dive({ when: NOON(d) }));
    expect(bins('Date', 'Monthly', winter)).toEqual([
      ['Jän 2013', 1],
      ['Feb 2013', 1],
    ]);
    expect(bins('Month of year', undefined, winter)).toEqual([
      ['Jän', 1],
      ['Feb', 1],
    ]);
  });

  it('knows the day of the week, from Sunday', () => {
    const days = ['2024-03-03', '2024-03-09', '2024-03-10'].map((d) => dive({ when: NOON(d) }));
    expect(bins('Day of week', undefined, days)).toEqual([
      ['Sunday', 2],
      ['Saturday', 1],
    ]);
  });
});

describe('bins of names', () => {
  it('takes people apart at the commas, and sorts them by code point', () => {
    const dives = [
      dive({ buddy: 'Zoe, anna ,, ', diveguide: 'Émile' }),
      dive({ buddy: 'Zoe', diveguide: 'Zoe' }),
    ];
    // Twice on one dive counts twice, as on the desktop.
    expect(bins('People', undefined, dives)).toEqual([
      ['Zoe', 3],
      ['anna', 1],
      ['Émile', 1],
    ]);
    expect(bins('Buddies', undefined, dives)).toEqual([
      ['Zoe', 2],
      ['anna', 1],
    ]);
    expect(bins('Dive guides', undefined, dives)).toEqual([
      ['Zoe', 1],
      ['Émile', 1],
    ]);
  });

  it('names equipment once per dive, and no dive without', () => {
    const dives = [
      dive({
        cylinders: [cylinder(0, 0, 'D12'), cylinder(500, 0, ' D12'), cylinder(0, 0, '')],
        weightsystems: [new WeightSystem(1, 'belt'), new WeightSystem(1, 'belt')],
        dcs: [computer([], { model: 'Perdix' }), computer([], { model: 'Perdix' })],
        suit: 'dry',
        tags: ['cave', 'deep'],
      }),
      dive(),
    ];
    expect(bins('Cylinder type', undefined, dives)).toEqual([['D12', 1]]);
    expect(bins('Weightsystem', undefined, dives)).toEqual([['belt', 1]]);
    expect(bins('Dive computer', undefined, dives)).toEqual([['Perdix', 1]]);
    expect(bins('Suit type', undefined, dives)).toEqual([['dry', 1]]);
    expect(bins('Tags', undefined, dives)).toEqual([
      ['cave', 1],
      ['deep', 1],
    ]);
  });

  it('sorts sites without regard to case, and keeps two of one name apart', () => {
    const site = (uuid: number, name: string) => Object.assign(new DiveSite(), { uuid, name });
    const sites = [site(3, 'blue Hole'), site(2, 'Arch'), site(1, 'Blue Hole'), site(4, 'ärger')];
    const dives = [...sites, null].map((diveSite) => dive({ diveSite }));
    const by = binner('Dive site');
    expect(by.binDives(dives, false).map(({ bin }) => (bin as DiveSite).uuid)).toEqual([
      2, 1, 3, 4,
    ]);
  });

  it('sorts trips by date and titles them with it', () => {
    const trip = (location: string, ...days: string[]) => {
      const made = Object.assign(new DiveTrip(), { location });
      made.dives = days.map((day) => dive({ when: NOON(day), divetrip: made }));
      return made;
    };
    const trips = [
      trip('Elba', '2021-03-09', '2021-03-10'),
      trip('', '2020-05-01'),
      trip('Attersee', '2021-04-01'),
    ];
    expect(bins('Dive trip', undefined, [...trips.flatMap((t) => t.dives), dive()])).toEqual([
      ['1 May 2020', 1],
      ['Elba, Mar 2021', 2],
      ['Attersee, 1 Apr 2021', 1],
    ]);
  });

  it('has a dive of an unknown mode as open circuit', () => {
    const dives = [DiveMode.FREEDIVE, DiveMode.OC, DiveMode.UNDEF_COMP_TYPE].map((divemode) =>
      dive({ dcs: [computer([], { divemode })] }),
    );
    expect(bins('Dive mode', undefined, dives)).toEqual([
      ['Open circuit', 2],
      ['Freedive', 1],
    ]);
  });

  it('shows a rating in stars', () => {
    const star = '\u{1F31F}';
    expect(bins('Rating', undefined, [dive({ rating: 2 }), dive()])).toEqual([
      ['', 1],
      [star + star, 1],
    ]);
  });
});

describe('bins of gases', () => {
  const dives = [
    dive({ cylinders: [cylinder(0), cylinder(209)] }),
    dive({ cylinders: [cylinder(320), cylinder(330), cylinder(1000)] }),
    dive({ cylinders: [cylinder(180, 450), cylinder(210, 350), cylinder(-1, -1)] }),
    dive({ cylinders: [] }),
  ];

  it('goes by kind, once for every cylinder', () => {
    expect(bins('Gas type', 'General', dives)).toEqual([
      ['Air', 2],
      ['Nitrox', 2],
      ['Hypoxic Trimix', 1],
      ['Normoxic Trimix', 1],
      ['Oxygen', 1],
    ]);
  });

  it('goes by steps, once for every bin, with air and oxygen apart', () => {
    expect(bins('Gas type', 'in 10% steps', dives)).toEqual([
      ['Air', 1],
      ['Oxygen', 1],
      ['EAN30–39', 1],
      ['10/40–19/49', 1],
      ['20/30–29/39', 1],
    ]);
    expect(bins('Gas type', 'in 2% steps', dives).map(([label]) => label)).toEqual([
      'Air',
      'Oxygen',
      'EAN32–33',
      '18/44–19/45',
      '20/34–21/35',
    ]);
  });

  it('measures the richest gas, and the one for the bottom', () => {
    const technical = dive({
      cylinders: [cylinder(500), cylinder(210, 350), cylinder(180, 350), cylinder(1000)],
    });
    expect(variable('O₂ (max)').measure(technical)).toBe(100);
    expect(variable('O₂ (bottom gas)').measure(technical)).toBe(18);
    expect(variable('He (max)').measure(technical)).toBe(35);
    expect(variable('O₂ (max)').measure(dive())).toBeNaN();
    expect(bins('O₂ (max)', 'In 5% steps', dives)).toEqual([
      ['20–25', 2],
      ['100–105', 1],
    ]);
  });
});

describe('NDL and deco', () => {
  const withDcs = (...dcs: DiveComputer[]) => dive({ dcs });

  it('is the least NDL below zero, or the time in deco above', () => {
    expect(
      ndlDecoMinutes(
        withDcs(
          computer([
            { time: 0, ndl: 1200 },
            { time: 60, ndl: 300 },
          ]),
        ),
      ),
    ).toBe(-5);
    // From the first sample in deco up to the first out of it.
    const inDeco = computer([
      { time: 0, ndl: 60 },
      { time: 100, inDeco: true },
      { time: 220, inDeco: true },
      { time: 400, ndl: 0 },
      { time: 500 },
    ]);
    expect(ndlDecoMinutes(withDcs(inDeco))).toBe(5);
    expect(ndlDecoMinutes(withDcs(computer([{ time: 0, ndl: 0 }])))).toBe(0);
  });

  it('has none for a freedive or without data', () => {
    expect(ndlDecoMinutes(withDcs(computer([{ time: 0 }, { time: 60 }])))).toBeNaN();
    const freedive = computer([{ time: 0, ndl: 60 }], { divemode: DiveMode.FREEDIVE });
    expect(ndlDecoMinutes(withDcs(freedive))).toBeNaN();
  });

  it('believes the most conservative computer', () => {
    const limit = (ndl: number) => computer([{ time: 0, ndl }]);
    const deco = (seconds: number) => computer([{ time: 0, inDeco: true }, { time: seconds }]);
    expect(ndlDecoMinutes(withDcs(limit(600), limit(300), limit(900)))).toBe(-5);
    expect(ndlDecoMinutes(withDcs(limit(60), deco(120), deco(600), limit(0)))).toBe(10);
  });

  it('bins it with finer steps near the boundary, open at both ends', () => {
    const limits = [7201, 7200, 7199, 120, 119, 0].map((ndl) =>
      withDcs(computer([{ time: 0, ndl }])),
    );
    const decos = [119, 120, 7200].map((time) =>
      withDcs(computer([{ time: 0, inDeco: true }, { time }])),
    );
    expect(bins('NDL / Deco time', undefined, [...limits, ...decos])).toEqual([
      ['NDL 120+', 3],
      ['NDL 0–2', 2],
      ['Deco 0–2', 2],
      ['Deco 2–5', 1],
      ['Deco 120+', 1],
    ]);
    const by = binner('NDL / Deco time');
    expect(by.formatWithUnit(8)).toBe('Deco 0–2');
    expect([0, 1, 7, 8, 16].map((bin) => by.scale!.formatLowerBound(bin))).toEqual([
      'NDL 120+',
      'NDL 90',
      'NDL 2',
      'Deco 0',
      'Deco 120',
    ]);
    expect([by.scale!.upperBound(16), by.scale!.formatUpperBound(16)]).toEqual([150, 'Deco 120+']);
  });
});

describe('what is made of the values', () => {
  const depths = (...meters: number[]) => meters.map((m) => dive({ maxdepth: m * 1000 }));
  const depth = variable('Max. Depth').measure;
  const box = (...meters: number[]) => {
    const { dives: _, ...numbers } = quartilesOf(valuesOf(depth, depths(...meters)));
    return numbers;
  };

  it('interpolates quartiles, for each remainder of four', () => {
    expect(box(4, 1, 3, 2)).toEqual({ min: 1, q1: 1.75, q2: 2.5, q3: 3.25, max: 4 });
    expect(box(5, 1, 3, 2, 4)).toEqual({ min: 1, q1: 2, q2: 3, q3: 4, max: 5 });
    expect(box(1, 2, 3, 4, 5, 6)).toEqual({ min: 1, q1: 2.25, q2: 3.5, q3: 4.75, max: 6 });
    expect(box(1, 2, 3, 4, 5, 6, 7)).toEqual({ min: 1, q1: 2.5, q2: 4, q3: 5.5, max: 7 });
  });

  it('has quartiles of few values, and none of none', () => {
    expect(box(7)).toEqual({ min: 7, q1: 7, q2: 7, q3: 7, max: 7 });
    expect(box(1, 5)).toEqual({ min: 1, q1: 2, q2: 3, q3: 4, max: 5 });
    expect(box(1, 2, 6)).toEqual({ min: 1, q1: 1.5, q2: 2, q3: 4, max: 6 });
    expect(box()).toEqual({ min: NaN, q1: NaN, q2: NaN, q3: NaN, max: NaN });
  });

  it('weighs the mean by time', () => {
    const dives = [
      dive({ maxdepth: 10000, duration: 3000 }),
      dive({ maxdepth: 20000, duration: 1000 }),
    ];
    const { dives: _, ...results } = applyOperations(depth, dives);
    expect(results).toEqual({
      Median: 15,
      Mean: 15,
      TimeWeightedMean: 12.5,
      Sum: 30,
      Min: 10,
      Max: 20,
    });
  });

  it('keeps dives of the same value in their order', () => {
    const dives = depths(20, 10, 20, 10);
    expect(valuesOf(depth, dives).map(({ d }) => dives.indexOf(d))).toEqual([1, 3, 0, 2]);
  });

  it('pairs only what a dive has both of', () => {
    const dives = [
      dive({ maxdepth: 20000, sac: 15000 }),
      dive({ maxdepth: 10000 }),
      dive({ maxdepth: 10000, sac: 20000 }),
      dive({ maxdepth: 10000, sac: 18000 }),
    ];
    expect(scatterOf(depth, variable('SAC').measure, dives).map(({ x, y }) => [x, y])).toEqual([
      [10, 18],
      [10, 20],
      [20, 15],
    ]);
  });

  it('drops bins without a value, but for those in between when filling', () => {
    const at = (year: number, sac: number) => dive({ when: NOON(`${year}-06-01`), sac });
    const dives = [at(2010, 0), at(2011, 9000), at(2012, 0), at(2014, 9000), at(2015, 0)];
    const by = binner('Date', 'Yearly');
    const years = (fillEmpty: boolean) =>
      binned(
        by,
        dives,
        fillEmpty,
        (ofBin) => valuesOf(variable('SAC').measure, ofBin),
        (values) => values.length === 0,
      ).map(({ bin, value }) => [bin, value.length]);
    expect(years(false)).toEqual([
      [2011, 1],
      [2014, 1],
    ]);
    expect(years(true)).toEqual([
      [2011, 1],
      [2012, 0],
      [2013, 0],
      [2014, 1],
    ]);
  });
});
