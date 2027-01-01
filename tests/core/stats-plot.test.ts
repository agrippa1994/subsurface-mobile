// AI-generated (Claude)
// bindings/stats-plot.cpp: the line through a scatter graph and the slices of a pie, which are
// the parts that decide something. Bins, axes and aggregates are in stats-variables.test.ts.

import { describe, expect, it } from 'vitest';

import { statsChart } from '../../modules/ssrf-core/src/core/api/stats-chart';
import { regressionOf } from '../../modules/ssrf-core/src/core/api/stats-plot';
import { Dive } from '../../modules/ssrf-core/src/core/model';
import { prefs, SI_UNITS } from '../../modules/ssrf-core/src/core/prefs';
import type { StatsChartConfigInput } from '../../modules/ssrf-core/src/types/stats-chart';

const dive = (fields: Partial<Dive>): Dive => Object.assign(new Dive(), fields);
const plot = (config: StatsChartConfigInput, dives: Dive[]) => statsChart({ config }, dives).chart;

describe('the regression', () => {
  const line = (...points: [number, number][]) =>
    regressionOf(points.map(([x, y]) => ({ x, y, d: new Dive() })));

  it('goes through two points, without a confidence area', () => {
    expect(line([0, 1], [2, 5])).toEqual({
      a: 2,
      b: 1,
      r2: 1,
      n: 2,
      fromX: 0,
      toX: 2,
      band: [],
    });
  });

  it('fits by least squares, with the area narrowest at the mean', () => {
    const fit = line([0, 0], [1, 1.1], [2, 1.9], [3, 3.2], [4, 3.8])!;
    expect(fit.a).toBeCloseTo(0.97, 12);
    expect(fit.b).toBeCloseTo(0.06, 12);
    // 1 - the squared residuals over the squared deviations
    expect(fit.r2).toBeCloseTo(1 - 0.091 / 9.5, 12);
    expect(fit.band).toHaveLength(51);
    expect([fit.band[0].x, fit.band[50].x]).toEqual([0, 4]);
    const widths = fit.band.map(({ low, high }) => high - low);
    expect(Math.min(...widths)).toBe(widths[25]);
    expect(widths[25]).toBeCloseTo(2 * 1.96 * Math.sqrt(0.091 / 3 / 5), 12);
  });

  it('is none for too few points, one x, or a slope that may be chance', () => {
    expect(line()).toBeNull();
    expect(line([1, 1])).toBeNull();
    expect(line([1, 1], [1, 2], [1, 3])).toBeNull();
    expect(line([0, 1], [1, 5], [2, 0], [3, 4])).toBeNull();
  });

  it('asks more of few points than of many', () => {
    // The same scatter around the same slope, once and four times.
    const points: [number, number][] = [
      [0, 0],
      [1, 3],
      [2, 0],
      [3, 3.5],
    ];
    expect(line(...points)).toBeNull();
    const many = [0, 1, 2, 3, 4].flatMap(() => points).sort((a, b) => a[0] - b[0]);
    expect(line(...many)).not.toBeNull();
  });
});

describe('the pie', () => {
  /** As many dives with each suit as it says. */
  const suits = (...counts: number[]) =>
    counts.flatMap((count, index) =>
      Array.from({ length: count }, () => dive({ suit: String.fromCharCode(97 + index) })),
    );
  function slices(counts: number[], sort: 'Bin' | 'Count' = 'Count') {
    const chart = { type: 'Pie', subtype: 'Pie' } as const;
    const pie = plot({ var1: 'Suit type', chart, sort }, suits(...counts));
    if (pie?.family !== 'pie') throw new Error(`not a pie: ${pie?.family}`);
    return pie.items;
  }
  const labels = (counts: number[], sort?: 'Bin' | 'Count') =>
    slices(counts, sort).map((item) => `${item.label} ${item.count}`);

  it('puts what is under 5% into one slice', () => {
    expect(labels([2, 50, 3, 40, 4, 1])).toEqual(['b 50', 'd 40', 'other (4 items) 10']);
    expect(slices([2, 50, 3, 40, 4, 1])[2].other).toEqual([
      { name: 'e', count: 4 },
      { name: 'c', count: 3 },
      { name: 'a', count: 2 },
      { name: 'f', count: 1 },
    ]);
  });

  it('orders by bin on either side of it', () => {
    expect(labels([2, 40, 3, 50, 4, 1], 'Bin')).toEqual(['b 40', 'd 50', 'other (4 items) 10']);
    expect(slices([2, 40, 3, 50, 4, 1], 'Bin')[2].other!.map((row) => row.name)).toEqual([
      'a',
      'c',
      'e',
      'f',
    ]);
  });

  it('has no list of one', () => {
    expect(labels([50, 48, 2])).toEqual(['a 50', 'b 48', 'c 2']);
  });

  it('shows up to five of many small ones', () => {
    const items = slices(new Array<number>(25).fill(1));
    expect(items).toHaveLength(6);
    expect(items[5]).toMatchObject({ label: 'other (20 items)', from: 5, to: 25, count: 20 });
  });

  it('lists a dive with two small buddies once', () => {
    const buddies = Array.from({ length: 24 }, (_, i) => `buddy ${10 + i}`).join(',');
    const only = dive({ buddy: buddies });
    const pie = plot({ var1: 'Buddies', chart: { type: 'Pie', subtype: 'Pie' } }, [only]);
    if (pie?.family !== 'pie') throw new Error('not a pie');
    expect(pie.items[5].count).toBe(19);
    expect(pie.items[5].dives).toEqual([only.id]);
  });
});

describe('the reply', () => {
  it('leaves the preferred units as they are', () => {
    const before = prefs.units;
    const { chart } = statsChart({ config: { var1: 'Max. Depth' }, units: { depth: 'ft' } }, [
      dive({ maxdepth: 10000 }),
    ]);
    expect(chart).toMatchObject({ catAxis: { unit: 'ft' } });
    expect(prefs.units).toEqual(before);
    expect(prefs.units).toEqual(SI_UNITS);
  });

  it('comes without a chart if asked', () => {
    expect(statsChart({ plot: false }, [])).not.toHaveProperty('chart');
    expect(statsChart({}, [])).toMatchObject({ dives: 0, chart: { family: 'empty' } });
  });

  it('has null for a mean over no time', () => {
    const chart = { type: 'DiscreteValue', subtype: 'Vertical' } as const;
    const config = { var1: 'Suit type', var2: 'Mean Depth', operation: 'TimeWeightedMean', chart };
    const values = plot(config as StatsChartConfigInput, [dive({ suit: 'dry', meandepth: 9000 })]);
    expect(values).toMatchObject({
      valAxis: { min: 0, max: 0 },
      items: [{ value: null, operations: { mean: 9, timeWeightedMean: null } }],
    });
  });
});
