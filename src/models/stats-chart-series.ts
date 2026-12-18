// AI-generated (Claude)
import type { StatsChart, StatsChartItem, StatsSegment } from './index';
import { t } from '@/i18n';

// --- Series beyond the palette ---------------------------------------------------------

/** The palette's size: more would need a hue nobody could tell from another. */
export const MAX_SERIES = 8;

const OTHER_LABEL = (n: number) => t('stats.otherSeries', { count: n });

/**
 * Keeps the largest series and folds the rest into a last "Other". A pie comes with its
 * own "other" already, but can still have up to twenty slices.
 */
export function foldSeries(chart: StatsChart): StatsChart {
  const series = chart.series;
  if (!series || series.length <= MAX_SERIES || !chart.items) {
    return chart;
  }
  return chart.family === 'pie' ? foldPie(chart) : foldSegments(chart, series);
}

function foldSegments(chart: StatsChart, series: string[]): StatsChart {
  const totals = series.map((_, index) => {
    let total = 0;
    for (const item of chart.items!) {
      total += item.segments?.[index]?.count ?? 0;
    }
    return { index, total };
  });
  const kept = new Set(
    [...totals]
      .sort((a, b) => b.total - a.total || a.index - b.index)
      .slice(0, MAX_SERIES - 1)
      .map((entry) => entry.index),
  );
  const folded = series.length - kept.size;
  const names = [...series.filter((_, index) => kept.has(index)), OTHER_LABEL(folded)];
  const items = chart.items!.map((item) => {
    const segments: StatsSegment[] = [];
    const rest: number[] = [];
    let restCount = 0;
    item.segments?.forEach((segment, index) => {
      if (kept.has(index)) {
        segments.push(segment);
      } else {
        restCount += segment.count;
        rest.push(...segment.dives);
      }
    });
    segments.push({ count: restCount, dives: [...new Set(rest)] });
    return { ...item, segments };
  });
  return { ...chart, series: names, items };
}

function foldPie(chart: StatsChart): StatsChart {
  const slices = chart.items!;
  const kept = new Set(
    slices
      .map((item, index) => ({ index, count: item.count, other: item.other !== undefined }))
      .filter((entry) => !entry.other)
      .sort((a, b) => b.count - a.count || a.index - b.index)
      .slice(0, MAX_SERIES - 1)
      .map((entry) => entry.index),
  );
  const items: StatsChartItem[] = [];
  const other: { name: string; count: number }[] = [];
  const dives: number[] = [];
  let at = 0;
  slices.forEach((item, index) => {
    if (kept.has(index)) {
      items.push({ ...item, from: at, to: at + item.count });
      at += item.count;
    } else {
      if (item.other) {
        other.push(...item.other);
      } else {
        other.push({ name: item.full, count: item.count });
      }
      dives.push(...(item.dives ?? []));
    }
  });
  const count = other.reduce((acc, row) => acc + row.count, 0);
  const label = t('stats.otherSlice', { count: other.length });
  items.push({
    label,
    full: label,
    from: at,
    to: at + count,
    count,
    total: slices[0].total,
    other,
    dives: [...new Set(dives)],
  });
  return { ...chart, items, series: items.map((item) => item.label) };
}
