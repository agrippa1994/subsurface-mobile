// AI-generated (Claude)
// Series beyond the palette. This is the one thing the app adds up in a chart: it moves
// nothing but which colour a dive is drawn in.

import type { StatsChart, StatsPie, StatsSegment, StatsSegments, StatsSlice } from './index';
import { t } from '@/i18n';

/** The palette's size: more would need a hue nobody could tell from another. */
export const MAX_SERIES = 8;

/**
 * Keeps the largest series and folds the rest into a last "Other". A pie comes with its
 * own "other" already, but can still have up to twenty slices.
 */
export function foldSeries(chart: StatsChart): StatsChart {
  switch (chart.family) {
    case 'pie':
      return chart.series.length > MAX_SERIES ? foldPie(chart) : chart;
    case 'segments':
      return chart.series.length > MAX_SERIES ? foldSegments(chart) : chart;
    default:
      return chart;
  }
}

/** The indices of the largest, which keep a colour of their own. */
function largest(counts: readonly { index: number; count: number }[]): Set<number> {
  return new Set(
    [...counts]
      .sort((a, b) => b.count - a.count || a.index - b.index)
      .slice(0, MAX_SERIES - 1)
      .map((entry) => entry.index),
  );
}

function foldSegments(chart: StatsSegments): StatsSegments {
  const { series } = chart;
  const kept = largest(
    series.map((_, index) => ({
      index,
      count: chart.items.reduce((sum, item) => sum + item.segments[index].count, 0),
    })),
  );
  const items = chart.items.map((item) => {
    const rest = item.segments.filter((_, index) => !kept.has(index));
    const other: StatsSegment = {
      count: rest.reduce((sum, segment) => sum + segment.count, 0),
      dives: [...new Set(rest.flatMap((segment) => segment.dives))],
    };
    return { ...item, segments: [...item.segments.filter((_, index) => kept.has(index)), other] };
  });
  const names = series.filter((_, index) => kept.has(index));
  return {
    ...chart,
    series: [...names, t('stats.otherSeries', { count: series.length - kept.size })],
    items,
  };
}

function foldPie(chart: StatsPie): StatsPie {
  const kept = largest(
    chart.items.flatMap((item, index) => (item.other ? [] : { index, count: item.count })),
  );
  const rest = chart.items.filter((_, index) => !kept.has(index));
  const other = rest.flatMap((item) => item.other ?? { name: item.full, count: item.count });
  const label = t('stats.otherSlice', { count: other.length });
  let at = 0;
  const place = (item: StatsSlice): StatsSlice => {
    const from = at;
    at += item.count;
    return { ...item, from, to: at };
  };
  const items = [
    ...chart.items.filter((_, index) => kept.has(index)),
    {
      label,
      full: label,
      from: 0,
      to: 0,
      count: other.reduce((sum, row) => sum + row.count, 0),
      total: chart.items[0].total,
      other,
      dives: [...new Set(rest.flatMap((item) => item.dives))],
    },
  ].map(place);
  return { ...chart, items, series: items.map((item) => item.label) };
}
