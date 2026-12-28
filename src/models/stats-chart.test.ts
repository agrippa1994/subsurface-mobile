// AI-generated (Claude)
import { describe, expect, it } from 'vitest';

import {
  boxesChart,
  countAxis,
  countsChart,
  dotsChart,
  EMPTY_CHART,
  pieChart,
  scatterChart,
  segmentsChart,
  valueAxis,
  valuesChart,
} from '../../tests/harness/stats-charts';
import { inGerman } from '../../tests/harness/german';
import en from '@/i18n/locales/en';
import type { StatsChartConfig, StatsChartOptions, StatsSlice } from './index';
import {
  axisName,
  axisTitle,
  binnerLabel,
  chartDescription,
  chartEmptyText,
  chartHeadline,
  chartOptionLabel,
  formatStat,
  groupVariables,
  percent,
  phoneFriendlyChart,
} from './stats-chart-words';
import { chartRows } from './stats-chart-rows';
import { chartSummary, selectionReadout } from './stats-chart-readout';
import { foldSeries, MAX_SERIES } from './stats-chart-series';
import { parseStatsConfig, STATS_PRESETS } from './stats-chart-config';

const features = {
  labels: true,
  legend: true,
  median: false,
  mean: false,
  quartiles: true,
  regression: true,
  confidence: true,
};

function config(partial: Partial<StatsChartConfig> = {}): StatsChartConfig {
  return {
    var1: 'Date',
    var2: null,
    binner1: 1,
    binner2: -1,
    operation: 'Invalid',
    chart: { type: 'HistogramCount', subtype: 'Vertical' },
    sort: 'Bin',
    features,
    ...partial,
  };
}

const options = (charts: StatsChartOptions['charts']): StatsChartOptions => ({
  var1: [],
  var2: [],
  binners1: [],
  binners2: [],
  operations: [],
  sorts: [],
  charts,
  features: [],
});

describe('labels', () => {
  it('says what an unbinned first variable means', () => {
    expect(binnerLabel('none')).toBe('Every dive on its own');
    expect(binnerLabel('in 5 m steps')).toBe('In 5 m steps');
    expect(binnerLabel('in 2 ℓ/min steps')).toBe('In 2 l/min steps');
    expect(binnerLabel('Yearly')).toBe('Per year');
  });

  it('marks a chart it does not recommend, without hiding it', () => {
    const option = { type: 'DiscreteCount', subtype: 'Vertical', name: 'n', subtypeName: 's', selected: false } as const;
    expect(chartOptionLabel({ ...option, warning: false })).toBe('Columns');
    expect(chartOptionLabel({ ...option, warning: true })).toBe('Columns, not ideal for this data');
  });

  it('words an axis in the language of the app, with its unit', () => {
    const depth = valueAxis({ name: 'Max. Depth', unit: 'm' });
    const year = { kind: 'date', name: 'Date', min: 0, max: 1 } as const;
    expect([depth, countAxis(3), year].map(axisTitle)).toEqual(['Max. Depth [m]', 'No. dives', 'Date']);
    expect(axisName(depth)).toBe('Max. Depth');
    // The core's own litre sign is not what the rest of the app writes.
    expect(axisTitle(valueAxis({ name: 'SAC', unit: 'ℓ/min' }))).toBe('SAC [l/min]');
    expect(formatStat(15.26, 1, 'ℓ/min')).toBe('15.3 l/min');
    expect(inGerman(() => [depth, countAxis(3), year].map(axisTitle))).toEqual([
      'Max. Tiefe [m]',
      'Anzahl Tauchgänge',
      'Datum',
    ]);
  });

  it('writes figures as German does', () => {
    inGerman(() => {
      expect(formatStat(15.26, 1, 'ℓ/min')).toBe('15,3 l/min');
      expect(percent(1, 3)).toBe('33,3%');
      expect(binnerLabel('in 0.10 cuft/min steps')).toBe('In 0,10 cuft/min-Stufen');
      expect(binnerLabel('General')).toBe('Allgemein');
    });
  });
});

describe('grouping the variables', () => {
  it('places nothing twice and loses nothing, even a variable it has not heard of', () => {
    const groups = groupVariables([
      { name: 'SAC', type: 'numeric', unit: '' },
      { name: 'Date', type: 'continuous', unit: '' },
      { name: 'Brand new', type: 'numeric', unit: '' },
    ]);
    expect(groups.map((g) => g.title)).toEqual(['When', 'Air and gas', 'Other']);
    expect(groups.flatMap((g) => g.variables.map((v) => v.name)).sort()).toEqual(['Brand new', 'Date', 'SAC']);
  });
});

describe('a phone-friendly form', () => {
  const horizontal = { type: 'DiscreteCount', subtype: 'Horizontal', name: '', subtypeName: '', warning: false, selected: false } as const;

  it('turns a long list of names into rows when the variable changes', () => {
    const result = phoneFriendlyChart(
      { kind: 'var1', value: 'Dive site' },
      config({ var1: 'Dive site', chart: { type: 'DiscreteCount', subtype: 'Vertical' } }),
      options([horizontal]),
    );
    expect(result).toEqual({ type: 'DiscreteCount', subtype: 'Horizontal' });
  });

  it('leaves a short fixed list standing, and any other change alone', () => {
    expect(
      phoneFriendlyChart(
        { kind: 'var1', value: 'Month of year' },
        config({ var1: 'Month of year', chart: { type: 'DiscreteCount', subtype: 'Vertical' } }),
        options([horizontal]),
      ),
    ).toBeNull();
    expect(
      phoneFriendlyChart(
        { kind: 'chart', value: { type: 'DiscreteCount', subtype: 'Vertical' } },
        config({ var1: 'Dive site', chart: { type: 'DiscreteCount', subtype: 'Vertical' } }),
        options([horizontal]),
      ),
    ).toBeNull();
  });

  it('does nothing when the state offers no horizontal form', () => {
    expect(
      phoneFriendlyChart(
        { kind: 'var1', value: 'Dive site' },
        config({ var1: 'Dive site', chart: { type: 'DiscreteCount', subtype: 'Vertical' } }),
        options([]),
      ),
    ).toBeNull();
  });
});

describe('plain words', () => {
  it('names the chart by what it compares', () => {
    expect(chartHeadline(config({ var1: 'Max. Depth', var2: 'SAC', chart: { type: 'ScatterPlot', subtype: 'Dots' } }))).toBe(
      'SAC against Max. Depth',
    );
    expect(chartHeadline(config({ var2: 'SAC', operation: 'Median', chart: { type: 'HistogramValue', subtype: 'Vertical' } }))).toBe(
      'Median SAC by Date',
    );
    expect(chartHeadline(config())).toBe('Dives by Date');
  });

  it('says how a dive with several buddies counts', () => {
    expect(chartDescription(config({ var1: 'People', chart: { type: 'DiscreteCount', subtype: 'Horizontal' } }))).toContain(
      'counts once for each',
    );
  });

  it('reports the trend, or that there is none', () => {
    const scatter = config({ var1: 'Max. Depth', var2: 'SAC', chart: { type: 'ScatterPlot', subtype: 'Dots' } });
    const regression = { a: 1, b: 0, r2: 0.82, n: 3, fromX: 0, toX: 1, band: [] };
    expect(chartDescription(scatter, scatterChart({ regression }))).toContain('82%');
    expect(chartDescription(scatter, scatterChart())).toContain('no trend');
    expect(chartDescription(scatter)).not.toContain('trend');
  });

  it('tells no dives apart from no value', () => {
    expect(chartEmptyText(config({ var2: 'SAC' }), 0)).toBe('No dives match the filter.');
    expect(chartEmptyText(config({ var2: 'SAC' }), 3)).toContain('value for SAC');
  });
});

describe('rows', () => {
  it('reads a count with its share, sized against the largest', () => {
    const rows = chartRows(
      countsChart([
        { count: 4, total: 10, full: '2020', dives: [1, 2, 3, 4] },
        { count: 6, total: 10, full: '2021', dives: [5, 6, 7, 8, 9, 10] },
      ]),
    );
    expect(rows[0]).toMatchObject({ label: '2020', value: '4 dives', detail: '40.0%', fraction: 4 / 6 });
    expect(rows[1].fraction).toBe(1);
    expect(rows[0].accessibilityLabel).toBe('2020: 4 dives, 40.0%');
  });

  it('reads a value with its unit, and says when there is none', () => {
    const rows = chartRows(
      valuesChart([{ value: 15.25, count: 3, dives: [1, 2, 3] }, { value: null }], {
        name: 'SAC',
        max: 20,
        decimals: 1,
        unit: 'l/min',
      }),
    );
    expect(rows[0].value).toBe('15.3 l/min');
    expect(rows[1]).toMatchObject({ value: 'No value', fraction: 0, detail: '' });
  });

  it('breaks a stack down by name', () => {
    const rows = chartRows(
      segmentsChart(
        ['Open circuit', 'CCR'],
        [{ count: 3, segments: [{ count: 2, dives: [1, 2] }, { count: 1, dives: [3] }] }],
      ),
    );
    expect(rows[0].detail).toBe('Open circuit: 2, CCR: 1');
    expect(rows[0].dives).toEqual([1, 2, 3]);
    expect(rows[0].segments.map((s) => s.fraction)).toEqual([2 / 3, 1 / 3]);
  });

  it('skips a box without values', () => {
    const rows = chartRows(
      boxesChart(
        [{ box: null }, { count: 2, box: { min: 1, q1: 2, q2: 3, q3: 4, max: 5 }, dives: [1, 2] }],
        { decimals: 1, unit: 'm' },
      ),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].value).toBe('3.0 m median');
  });
});

describe('the readout', () => {
  it('gives every operation of a bar', () => {
    const operations = { median: 10, mean: 11, timeWeightedMean: 12, sum: 22, min: 5, max: 17 };
    const chart = valuesChart(
      [{ value: 10, count: 2, dives: [1, 2], full: '2020', operations }],
      { max: 20, decimals: 1, unit: 'm' },
    );
    const readout = selectionReadout(chart, { kind: 'item', item: 0, segment: null })!;
    expect(readout.title).toBe('2020');
    expect(readout.lines).toContainEqual({ label: 'Median', value: '10.0 m' });
    expect(readout.lines).toContainEqual({ label: 'Highest', value: '17.0 m' });
    expect(readout.dives).toEqual([1, 2]);
  });

  it('narrows to the segment under the finger', () => {
    const chart = segmentsChart(
      ['A', 'B'],
      [{ count: 4, full: 'y', segments: [{ count: 1, dives: [1] }, { count: 3, dives: [2, 3, 4] }] }],
    );
    const whole = selectionReadout(chart, { kind: 'item', item: 0, segment: null })!;
    expect(whole.dives).toEqual([1, 2, 3, 4]);
    const [row] = chartRows(chart);
    expect(row.dives).toEqual(whole.dives);
    expect(row.detail).toBe(whole.lines.slice(1).map(line => line.label + ': ' + line.value).join(', '));
    const one = selectionReadout(chart, { kind: 'item', item: 0, segment: 1 })!;
    expect(one.title).toBe('y, B');
    expect(one.dives).toEqual([2, 3, 4]);
    expect(one.lines).toContainEqual({ label: 'Share of the bar', value: '75.0%' });
  });

  it('reads a dot in the units of its axes', () => {
    const chart = scatterChart({
      catAxis: valueAxis({ name: 'Max. Depth', decimals: 1, unit: 'm' }),
      valAxis: valueAxis({ name: 'SAC', unit: 'l/min' }),
      points: { x: [20.5], y: [14.4], dives: [7] },
    });
    const readout = selectionReadout(chart, { kind: 'point', point: 0 })!;
    expect(readout.lines).toEqual([
      { label: 'Max. Depth', value: '20.5 m' },
      { label: 'SAC', value: '14 l/min' },
    ]);
    expect(readout.dives).toEqual([7]);
    expect(selectionReadout(chart, { kind: 'point', point: 3 })).toBeNull();
    expect(selectionReadout(chart, null)).toBeNull();
  });
});

describe('what VoiceOver hears', () => {
  it('summarises a chart in one breath, with its peak', () => {
    const chart = countsChart([
      { count: 4, total: 10, full: '2020' },
      { count: 6, total: 10, full: '2021' },
    ]);
    expect(chartSummary(config(), chart, 10)).toBe('Dives by Date. 2 groups, 10 dives. Largest: 2021, 6 dives.');
  });

  it('names the peak of columns of dots by its dives, not as a value of the axis', () => {
    const columns = config({ var1: 'Dive mode', var2: 'Max. Depth', chart: { type: 'DiscreteScatter', subtype: 'Dots' } });
    const chart = dotsChart(
      [{ full: 'Open circuit', count: 3, quartiles: { q1: 1, q2: 2, q3: 3 } }],
      { x: [0], y: [2], dives: [1] },
      { unit: 'm' },
    );
    expect(chartSummary(columns, chart, 3)).toContain('Largest: Open circuit, 3 dives.');
  });

  it('says whether a scatter has a trend', () => {
    const scatter = config({ var1: 'Max. Depth', var2: 'SAC', chart: { type: 'ScatterPlot', subtype: 'Dots' } });
    const chart = scatterChart({ points: { x: [1, 2], y: [1, 2], dives: [1, 2] } });
    expect(chartSummary(scatter, chart, 2)).toContain('no clear trend');
    expect(
      chartSummary(scatter, { ...chart, regression: { a: -1, b: 0, r2: 0.5, n: 2, fromX: 0, toX: 1, band: [] } }, 2),
    ).toContain('falls, explaining 50%');
  });

  it('says why an empty chart is empty', () => {
    expect(chartSummary(config(), EMPTY_CHART, 0)).toContain('No dives match');
  });
});

describe('folding series past the palette', () => {
  const series = Array.from({ length: 10 }, (_, i) => `s${i}`);
  const segments = (counts: number[]) => counts.map((count, i) => ({ count, dives: count > 0 ? [i * 100 + count] : [] }));

  it('leaves a chart within the palette alone', () => {
    const chart = segmentsChart(['a', 'b'], [{ count: 1, segments: segments([1, 0]) }]);
    expect(foldSeries(chart)).toBe(chart);
  });

  it('keeps the largest, folding the rest without losing a dive', () => {
    const counts = [1, 9, 2, 8, 3, 7, 4, 6, 5, 10];
    const folded = foldSeries(segmentsChart(series, [{ count: 55, segments: segments(counts) }]));
    if (folded.family !== 'segments') throw new Error('expected segments');
    expect(folded.series).toHaveLength(MAX_SERIES);
    expect(folded.series[MAX_SERIES - 1]).toBe('Other (3)');
    const after = folded.items[0].segments;
    expect(after.reduce((acc, s) => acc + s.count, 0)).toBe(55);
    expect(after.flatMap((s) => s.dives)).toHaveLength(10);
    // 1, 2 and 3 are the smallest, and are what folded.
    expect(after[MAX_SERIES - 1].count).toBe(6);
    expect(folded.series).not.toContain('s0');
    expect(folded.series).toContain('s9');
  });

  it('folds a pie, joining the "other" it already has', () => {
    const slice = (count: number, from: number, other = false): StatsSlice => ({
      label: `n${count}`,
      full: `n${count}`,
      from,
      to: from + count,
      count,
      total: 100,
      dives: [count],
      ...(other ? { other: [{ name: 'x', count }] } : {}),
    });
    const items = [20, 15, 12, 11, 10, 9, 8, 6, 5, 4].reduce<StatsSlice[]>((acc, count, i) => {
      const from = acc.length > 0 ? acc[acc.length - 1].to : 0;
      return [...acc, slice(count, from, i === 9)];
    }, []);
    const folded = foldSeries(pieChart(items));
    if (folded.family !== 'pie') throw new Error('expected a pie');
    expect(folded.items).toHaveLength(MAX_SERIES);
    expect(folded.items.reduce((acc, i) => acc + i.count, 0)).toBe(100);
    const other = folded.items[MAX_SERIES - 1];
    expect(other.other!.map((row) => row.count).sort((a, b) => a - b)).toEqual([4, 5, 6]);
    expect(other.to).toBe(100);
  });
});

describe('saved configuration', () => {
  it('reads what it wrote, and drops what is not one', () => {
    const saved = config();
    expect(parseStatsConfig(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
    expect(parseStatsConfig(null)).toBeNull();
    expect(parseStatsConfig({ var1: 3 })).toBeNull();
    expect(parseStatsConfig('Date')).toBeNull();
  });
});

describe('the presets', () => {
  it('are the questions there are words for, each once', () => {
    expect(STATS_PRESETS.map((p) => p.key).sort()).toEqual(Object.keys(en.stats.preset).sort());
  });
});
