// AI-generated (Claude)
// The charts of the statistics overview. Each is an ordinary configuration of the chart
// engine, as the presets are (stats-chart-config.ts), so the overview says the same as a
// chart the diver builds. tests/stats-chart-presets.test.ts holds the binner indices
// against upstream's lists.

import type { StatsChart, StatsChartConfigInput, StatsSummary } from './index';
import { chartRows } from './stats-chart-rows';
import { t } from '@/i18n';

export type OverviewChart = {
  key: string;
  title: string;
  /** Over the chart until a bar is tapped. */
  hint: string;
  /** In place of a chart with nothing in it. */
  empty: string;
  config: StatsChartConfigInput;
};

export type ChartPeriod = 'month' | 'year';

/**
 * Months up to two years, calendar years beyond that: a bar per month over a
 * fifteen-year logbook is unreadable on a phone.
 */
export function periodOf(summary: Pick<StatsSummary, 'firstWhen' | 'lastWhen'>): ChartPeriod {
  const month = (when: number) => {
    const date = new Date(when * 1000);
    return date.getUTCFullYear() * 12 + date.getUTCMonth();
  };
  return month(summary.lastWhen) - month(summary.firstWhen) >= 24 ? 'year' : 'month';
}

const COUNT = { type: 'HistogramCount', subtype: 'Vertical' } as const;

export function overviewCharts(period: ChartPeriod): OverviewChart[] {
  const yearly = period === 'year';
  // Upstream's binners of a date are none, yearly, quarterly and monthly.
  const binner1 = yearly ? 1 : 3;
  const counted = { hint: t('charts.tapBarCount'), empty: t('charts.noDivesMatch') };
  return [
    {
      ...counted,
      key: 'dives',
      title: yearly ? t('statsScreen.perYear') : t('statsScreen.perMonth'),
      config: { var1: 'Date', binner1, chart: COUNT },
    },
    {
      ...counted,
      key: 'depth',
      title: t('statsScreen.divesByDepth'),
      // 10 m or 30 ft.
      config: { var1: 'Max. Depth', binner1: 2, chart: COUNT },
    },
    {
      ...counted,
      key: 'duration',
      title: t('statsScreen.divesByDuration'),
      // 10 minutes.
      config: { var1: 'Duration', binner1: 2, chart: COUNT },
    },
    {
      key: 'sac',
      title: yearly ? t('statsScreen.sacPerYear') : t('statsScreen.sacPerMonth'),
      hint: t('statsScreen.tapBar'),
      empty: t('statsScreen.noSac'),
      // By dive time, as the average SAC of the tiles is.
      config: {
        var1: 'Date',
        binner1,
        var2: 'SAC',
        operation: 'TimeWeightedMean',
        chart: { type: 'HistogramValue', subtype: 'Vertical' },
      },
    },
  ];
}

/** Whether there is a bar to draw. Bins without a value, such as a SAC, have none. */
export function hasBars(chart: StatsChart): boolean {
  return chart.family === 'values'
    ? chart.items.some(({ value }) => value !== null)
    : chart.family !== 'empty';
}

/** Every bar in words, "2013: 11 dives", in the order they stand. */
export function barLines(chart: StatsChart): string[] {
  return chartRows(chart).map(({ label, value }) => `${label}: ${value}`);
}
