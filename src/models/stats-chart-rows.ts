// AI-generated (Claude)
// The table under a statistics chart, and a horizontal chart itself: a row per bin.

import type {
  StatsBoxes,
  StatsChart,
  StatsCounts,
  StatsDots,
  StatsPie,
  StatsSegment,
  StatsSegments,
  StatsValues,
} from './index';
import { formatStat, percent } from './stats-chart-words';
import { t } from '@/i18n';

export type StatRow = {
  key: string;
  label: string;
  /** What the row reads, with its unit. */
  value: string;
  detail: string;
  /** Bar length against the largest row: 0 to 1. Null for a row without one. */
  fraction: number | null;
  /** Below zero when a value axis reaches under it. */
  negative: boolean;
  /** Stacked and grouped: each series' share of the whole bar. */
  segments: { series: number; fraction: number }[];
  /** The swatch of a pie slice. */
  series: number | null;
  dives: number[];
  accessibilityLabel: string;
};

type RowParts = Pick<StatRow, 'value' | 'detail' | 'dives'> & Partial<StatRow>;

function statRow(index: number, label: string, parts: RowParts): StatRow {
  return {
    key: String(index),
    label,
    fraction: null,
    negative: false,
    segments: [],
    series: null,
    accessibilityLabel: `${label}: ${[parts.value, parts.detail].filter(Boolean).join(', ')}`,
    ...parts,
  };
}

export function chartRows(chart: StatsChart): StatRow[] {
  switch (chart.family) {
    case 'counts':
      return countRows(chart);
    case 'values':
      return valueRows(chart);
    case 'segments':
      return segmentRows(chart);
    case 'pie':
      return pieRows(chart);
    case 'boxes':
      return boxRows(chart);
    case 'dots':
      return dotRows(chart);
    case 'scatter':
    case 'empty':
      return [];
  }
}

/** A horizontal chart is its rows, each with a bar. Nothing else draws it. */
export function drawnAsRows(chart: StatsChart): boolean {
  return 'horizontal' in chart && chart.horizontal;
}

/** Against the largest, 0 if that is nothing. */
function fractionOf(value: number, peak: number): number {
  return peak > 0 ? value / peak : 0;
}

function countRows({ items }: StatsCounts): StatRow[] {
  const peak = Math.max(0, ...items.map((item) => item.count));
  return items.map((item, index) =>
    statRow(index, item.full, {
      value: t('common.diveCount', { count: item.count }),
      detail: percent(item.count, item.total),
      fraction: fractionOf(item.count, peak),
      dives: item.dives,
    }),
  );
}

function valueRows({ items, valAxis: { decimals, unit } }: StatsValues): StatRow[] {
  const peak = Math.max(0, ...items.map((item) => Math.abs(item.value ?? 0)));
  return items.map(({ value, count, dives, full }, index) =>
    statRow(index, full, {
      value: value === null ? t('stats.noValue') : formatStat(value, decimals, unit),
      detail: count > 0 ? t('common.diveCount', { count }) : '',
      fraction: fractionOf(Math.abs(value ?? 0), peak),
      negative: value !== null && value < 0,
      dives,
    }),
  );
}

function segmentRows(chart: StatsSegments): StatRow[] {
  const peak = Math.max(
    0,
    ...chart.items.flatMap((item) =>
      chart.stacked ? item.count : item.segments.map((segment) => segment.count),
    ),
  );
  return chart.items.map((item, index) => {
    const { dives, lines } = segmentValues(chart.series, item.segments);
    const value = t('common.diveCount', { count: item.count });
    const detail = lines.map((line) => `${line.label}: ${line.value}`).join(', ');
    return statRow(index, item.full, {
      value,
      detail,
      fraction: fractionOf(item.count, peak),
      segments: item.segments.map((segment, series) => ({
        series,
        fraction: fractionOf(segment.count, peak),
      })),
      dives,
      accessibilityLabel: `${item.full}: ${[value, detail].filter(Boolean).join('. ')}`,
    });
  });
}

/** The dives of all segments, once each, and what each of them that has any holds. */
export function segmentValues(series: readonly string[], segments: readonly StatsSegment[]) {
  return {
    dives: [...new Set(segments.flatMap((segment) => segment.dives))],
    lines: segments.flatMap((segment, i) =>
      segment.count > 0 ? [{ label: series[i], value: String(segment.count) }] : [],
    ),
  };
}

function pieRows({ items }: StatsPie): StatRow[] {
  return items.map((item, index) =>
    statRow(index, item.full, {
      value: t('common.diveCount', { count: item.count }),
      detail: percent(item.count, item.total),
      series: index,
      dives: item.dives,
    }),
  );
}

function boxRows({ items, valAxis: { decimals, unit } }: StatsBoxes): StatRow[] {
  return items.flatMap(({ box, count, dives, full }, index) =>
    box === null
      ? []
      : statRow(index, full, {
          value: t('stats.medianValue', { value: formatStat(box.q2, decimals, unit) }),
          detail: t('stats.range', {
            from: formatStat(box.min, decimals),
            to: formatStat(box.max, decimals, unit),
            dives: t('common.diveCount', { count }),
          }),
          dives,
        }),
  );
}

function dotRows({ items, valAxis: { decimals, unit } }: StatsDots): StatRow[] {
  return items.flatMap(({ quartiles, count, dives, full }, index) =>
    quartiles === null
      ? []
      : statRow(index, full, {
          value: t('stats.medianValue', { value: formatStat(quartiles.q2, decimals, unit) }),
          detail: t('common.diveCount', { count }),
          dives,
        }),
  );
}
