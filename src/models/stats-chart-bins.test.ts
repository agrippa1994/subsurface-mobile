// AI-generated (Claude)
// The names of bins. That these are the names the core really has is in
// tests/stats-chart-presets.test.ts.

import { describe, expect, it } from 'vitest';

import { inGerman } from '../../tests/harness/german';
import {
  countsChart,
  EMPTY_CHART,
  pieChart,
  scatterChart,
  segmentsChart,
} from '../../tests/harness/stats-charts';
import type { StatsBin, StatsChart, StatsChartResult } from './index';
import { chartInWords } from './stats-chart-bins';
import { selectionReadout } from './stats-chart-readout';
import { chartRows } from './stats-chart-rows';

/** The chart of a reply, as the screens get it. */
function worded<Chart extends StatsChart>(chart: Chart, var1: string, var2: string | null = null) {
  const result = { config: { var1, var2 }, chart } as unknown as StatsChartResult;
  return chartInWords(result).chart as Chart;
}

/** Bins of a variable with these names, as they are called in the app. */
function named(var1: string, labels: string[]): string[] {
  const bins: Partial<StatsBin>[] = labels.map((label) => ({ label, full: label }));
  return chartRows(worded(countsChart(bins), var1)).map(({ label }) => label);
}

describe('the bins of the core', () => {
  it('counts the stars of a rating, and says where there is none', () => {
    const STAR = '\u{1F31F}';
    expect(named('Rating', ['', STAR, STAR.repeat(3)])).toEqual(['Not set', '1 star', '3 stars']);
    expect(named('Suit type', ['  '])).toEqual(['Not set']);
  });

  it('are in the language of the app', () => {
    expect(named('Dive mode', ['Open circuit', 'CCR', 'pSCR', 'Freedive'])).toEqual([
      'Open circuit',
      'CCR',
      'pSCR',
      'Freedive',
    ]);
    inGerman(() => {
      expect(named('Dive mode', ['Open circuit', 'CCR', 'pSCR', 'Freedive'])).toEqual([
        'Offener Kreislauf',
        'CCR',
        'pSCR',
        'Apnoe',
      ]);
      expect(named('Gas type', ['Air', 'Nitrox', 'Hypoxic Trimix', 'EAN32–33'])).toEqual([
        'Luft',
        'Nitrox',
        'Hypoxisches Trimix',
        'EAN32–33',
      ]);
      expect(named('NDL / Deco time', ['NDL 0–2', 'Deco 0–2', 'Deco 120+'])).toEqual([
        'NDL 0–2',
        'Deko 0–2',
        'Deko 120+',
      ]);
      expect(named('Dive computer', ['Suunto D5', 'manually added dive'])).toEqual([
        'Suunto D5',
        'Manuell hinzugefügter Tauchgang',
      ]);
    });
  });

  it('have the comma and the litre of the app, on the axis too', () => {
    const chart = countsChart([
      { label: '0.40–0.50', full: '0.40–0.50 cuft/min', tick: '0.40' },
      { label: '10–15', full: '10–15 ℓ/min', tick: '10' },
    ]);
    const [cuft, liters] = inGerman(() => worded(chart, 'SAC')).items;
    expect(cuft).toMatchObject({ label: '0,40–0,50', full: '0,40–0,50 cuft/min', tick: '0,40' });
    expect(liters).toMatchObject({ full: '10–15 l/min', tick: '10' });
  });
});

describe('what the diver wrote', () => {
  // The same words, and a figure: a tag, a site and a suit are nobody's to translate.
  it('stays, even where it reads like a name of the core', () => {
    const own = ['Open circuit', 'Air', 'Sunday', 'Deco 2.5', '7.5 mm', '\u{1F31F}'];
    for (const variable of ['Tags', 'Dive site', 'Dive trip', 'Suit type', 'People']) {
      expect(inGerman(() => named(variable, own))).toEqual(own);
    }
  });
});

describe('a chart of two variables', () => {
  const stacks = segmentsChart(
    ['Open circuit', 'Freedive'],
    [
      {
        label: 'Open circuit',
        full: 'Open circuit',
        count: 3,
        segments: [{ count: 2, dives: [1, 2] }, { count: 1, dives: [3] }],
      },
    ],
  );

  it('has the series of the second, in the legend, the rows and the readout', () => {
    inGerman(() => {
      const chart = worded(stacks, 'Tags', 'Dive mode');
      expect(chart.series).toEqual(['Offener Kreislauf', 'Apnoe']);
      const [row] = chartRows(chart);
      expect(row.label).toBe('Open circuit');
      expect(row.detail).toBe('Offener Kreislauf: 2, Apnoe: 1');
      const readout = selectionReadout(chart, { kind: 'item', item: 0, segment: 1 });
      expect(readout).toMatchObject({ title: 'Open circuit, Apnoe', dives: [3] });
    });
  });
});

describe('a pie', () => {
  it('names the slice of the small ones, and what is in it', () => {
    const slice = (label: string, from: number, count: number) => ({
      label,
      full: label,
      from,
      to: from + count,
      count,
      total: 10,
      dives: [],
    });
    const small = [
      { name: 'Air', count: 1 },
      { name: 'Oxygen', count: 1 },
    ];
    const pie = pieChart([
      slice('Nitrox', 0, 8),
      { ...slice('other (2 items)', 8, 2), other: small },
    ]);
    const german = inGerman(() => worded(pie, 'Gas type'));
    expect(german.series).toEqual(['Nitrox', 'sonstige (2 Einträge)']);
    expect(german.items[1].other?.map(({ name }) => name)).toEqual(['Luft', 'Sauerstoff']);
    expect(worded(pie, 'Gas type').series).toEqual(['Nitrox', 'other (2 items)']);
  });
});

it('leaves a chart without bins as it is', () => {
  expect(worded(EMPTY_CHART, 'Date')).toBe(EMPTY_CHART);
  const scatter = scatterChart();
  expect(worded(scatter, 'Max. Depth', 'SAC')).toBe(scatter);
});
