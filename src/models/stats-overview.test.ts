// AI-generated (Claude)
// The overview's charts without the core. What the core makes of their configurations is in
// tests/stats-chart-presets.test.ts.

import { describe, expect, it } from 'vitest';

import { countsChart, EMPTY_CHART, valuesChart } from '../../tests/harness/stats-charts';
import { barLines, hasBars, overviewCharts, periodOf } from './stats-overview';

const when = (year: number, month: number) => Date.UTC(year, month - 1, 15) / 1000;

describe('periodOf', () => {
  it('takes months for up to two years, and years beyond', () => {
    expect(periodOf({ firstWhen: when(2024, 1), lastWhen: when(2025, 12) })).toBe('month');
    expect(periodOf({ firstWhen: when(2024, 1), lastWhen: when(2026, 1) })).toBe('year');
    expect(periodOf({ firstWhen: when(2024, 5), lastWhen: when(2024, 5) })).toBe('month');
    expect(periodOf({ firstWhen: 0, lastWhen: 0 })).toBe('month');
  });
});

describe('overviewCharts', () => {
  it('says in its titles which period the bars are', () => {
    const titles = (period: 'month' | 'year') => overviewCharts(period).map(({ title }) => title);
    expect(titles('year')).toContain('Dives per year');
    expect(titles('month')).toContain('Average SAC per month');
  });
});

describe('a chart in words', () => {
  it('reads every bar, a year without dives included', () => {
    const chart = countsChart([
      { full: '2011', count: 12, total: 23 },
      { full: '2012', count: 0, total: 23 },
      { full: '2013', count: 1, total: 23 },
    ]);
    expect(barLines(chart)).toEqual(['2011: 12 dives', '2012: 0 dives', '2013: 1 dive']);
    expect(hasBars(chart)).toBe(true);
  });

  it('has nothing to draw where no bin has a value', () => {
    expect(hasBars(EMPTY_CHART)).toBe(false);
    expect(hasBars(valuesChart([{ value: null }], {}))).toBe(false);
    expect(hasBars(valuesChart([{ value: null }, { value: 12 }], {}))).toBe(true);
  });
});
