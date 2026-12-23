// AI-generated (Claude)
// What a statistics chart says about the mark under the finger, and what VoiceOver says of
// the whole of it.

import type {
  StatsAxis,
  StatsChart,
  StatsChartConfig,
  StatsChartOptions,
  StatsDots,
  StatsScatter,
  StatsValueAxis,
} from './index';
import { chartRows, segmentValues } from './stats-chart-rows';
import {
  binLabel,
  chartEmptyText,
  chartHeadline,
  diveCount,
  formatDay,
  formatStat,
  percent,
  variableLabel,
} from './stats-chart-words';
import { t } from '@/i18n';

// --- Selection -----------------------------------------------------------------------

export type ChartSelection =
  | { kind: 'item'; item: number; segment: number | null }
  | { kind: 'point'; point: number }
  | null;

type Line = { label: string; value: string };

export type SelectionReadout = {
  title: string;
  lines: Line[];
  dives: number[];
};

export function selectionReadout(
  chart: StatsChart,
  selection: ChartSelection,
): SelectionReadout | null {
  if (!selection || chart.family === 'empty') {
    return null;
  }
  if (selection.kind === 'point') {
    return 'points' in chart ? pointReadout(chart, selection.point) : null;
  }
  return chart.family === 'scatter' ? null : itemReadout(chart, selection.item, selection.segment);
}

function itemReadout(
  chart: Exclude<StatsChart, StatsScatter | { family: 'empty' }>,
  index: number,
  segment: number | null,
): SelectionReadout | null {
  const bin = chart.items[index];
  if (!bin) {
    return null;
  }
  const title = binLabel(bin.full);
  const dives = { label: t('stats.readout.dives'), value: String(bin.count) };
  switch (chart.family) {
    case 'counts': {
      const item = chart.items[index];
      const share = { label: t('stats.readout.share'), value: percent(item.count, item.total) };
      return { title, lines: [dives, ...(share.value ? [share] : [])], dives: item.dives };
    }
    case 'values': {
      const item = chart.items[index];
      const { operations } = item;
      const line = reader(chart.valAxis);
      return {
        title,
        lines: [
          dives,
          ...line(t('stats.readout.median'), operations?.median),
          ...line(t('stats.readout.mean'), operations?.mean),
          ...line(t('stats.readout.timeWeightedMean'), operations?.timeWeightedMean),
          ...line(t('stats.readout.lowest'), operations?.min),
          ...line(t('stats.readout.highest'), operations?.max),
        ],
        dives: item.dives,
      };
    }
    case 'segments': {
      const item = chart.items[index];
      const chosen = segment === null ? undefined : item.segments[segment];
      if (segment !== null && chosen) {
        return {
          title: `${title}, ${binLabel(chart.series[segment])}`,
          lines: [
            { label: t('stats.readout.dives'), value: String(chosen.count) },
            { label: t('stats.readout.shareOfBar'), value: percent(chosen.count, item.count) },
          ],
          dives: chosen.dives,
        };
      }
      const all = segmentValues(chart.series, item.segments);
      return { title, lines: [dives, ...all.lines], dives: all.dives };
    }
    case 'pie': {
      const item = chart.items[index];
      return {
        title,
        lines: [
          dives,
          { label: t('stats.readout.share'), value: percent(item.count, item.total) },
          ...(item.other ?? [])
            .slice(0, 6)
            .map(({ name, count }) => ({ label: binLabel(name), value: String(count) })),
        ],
        dives: item.dives,
      };
    }
    case 'boxes': {
      const item = chart.items[index];
      const { box } = item;
      const line = reader(chart.valAxis);
      return {
        title,
        lines: [
          dives,
          ...line(t('stats.readout.highest'), box?.max),
          ...line(t('stats.readout.thirdQuartile'), box?.q3),
          ...line(t('stats.readout.median'), box?.q2),
          ...line(t('stats.readout.firstQuartile'), box?.q1),
          ...line(t('stats.readout.lowest'), box?.min),
        ],
        dives: item.dives,
      };
    }
    case 'dots': {
      const item = chart.items[index];
      const { quartiles } = item;
      const line = reader(chart.valAxis);
      return {
        title,
        lines: [
          dives,
          ...line(t('stats.readout.firstQuartile'), quartiles?.q1),
          ...line(t('stats.readout.median'), quartiles?.q2),
          ...line(t('stats.readout.thirdQuartile'), quartiles?.q3),
        ],
        dives: item.dives,
      };
    }
  }
}

/** A figure as a line of the readout, or no line for one there is not. */
function reader({ decimals, unit }: StatsValueAxis) {
  return (label: string, value: number | null | undefined): Line[] =>
    value === null || value === undefined
      ? []
      : [{ label, value: formatStat(value, decimals, unit) }];
}

function pointReadout(chart: StatsScatter | StatsDots, index: number): SelectionReadout | null {
  const { points, valAxis } = chart;
  if (index < 0 || index >= points.dives.length) {
    return null;
  }
  return {
    title: t('stats.readout.oneDive'),
    lines: [
      { label: axisName(chart.catAxis), value: xText(chart, points.x[index]) },
      {
        label: axisName(valAxis),
        value: formatStat(points.y[index], valAxis.decimals, valAxis.unit),
      },
    ],
    dives: [points.dives[index]],
  };
}

function xText(chart: StatsScatter | StatsDots, x: number): string {
  if (chart.family === 'dots') {
    return binLabel(chart.items[Math.round(x)].full);
  }
  const { catAxis } = chart;
  return catAxis.kind === 'date'
    ? formatDay(x)
    : formatStat(x, catAxis.decimals, catAxis.unit);
}

/** The readout's title for a dot, once its dive is known. */
export function dotTitle(siteName: string, when: number): string {
  const date = formatDay(when / 86400);
  return siteName.trim() === '' ? date : `${siteName}, ${date}`;
}

/** An axis title without its unit, which the value carries. */
function axisName(axis: StatsAxis): string {
  return variableLabel(axis.title.replace(/ \[[^\]]*\]$/, ''));
}

// --- What VoiceOver says --------------------------------------------------------------

/**
 * A chart's summary. VoiceOver cannot walk a canvas, so this says what it shows and
 * where it peaks, and the rows below it carry the values one at a time.
 */
export function chartSummary(
  config: StatsChartConfig,
  chart: StatsChart,
  dives: number,
  options?: StatsChartOptions | null,
): string {
  const head = chartHeadline(config, options);
  if (chart.family === 'empty') {
    return `${head}. ${chartEmptyText(config, dives)}`;
  }
  if (chart.family === 'scatter') {
    const { regression } = chart;
    const percent = Math.round((regression?.r2 ?? 0) * 100);
    const trend = regression
      ? regression.a >= 0
        ? t('stats.summary.rises', { percent })
        : t('stats.summary.falls', { percent })
      : t('stats.summary.noTrend');
    return `${head}. ${t('stats.summary.scatter', { count: chart.points.dives.length })} ${trend}`;
  }
  const peak = largest(chart);
  const groups = t('stats.summary.groups', {
    count: chartRows(chart).length,
    dives: diveCount(dives),
  });
  return `${head}. ${groups}${peak ? ` ${t('stats.summary.largest', { peak })}` : ''}`;
}

/** The bin that sticks out: by its value where the chart is of values, else by its dives. */
function largest(chart: Exclude<StatsChart, StatsScatter | { family: 'empty' }>): string | null {
  let best: { name: string; size: number; text: string } | null = null;
  const offer = (name: string, size: number | null | undefined, text: (size: number) => string) => {
    if (size !== null && size !== undefined && (best === null || size > best.size)) {
      best = { name, size, text: text(size) };
    }
  };
  if (chart.family === 'values' || chart.family === 'boxes') {
    const { decimals, unit } = chart.valAxis;
    const text = (value: number) => formatStat(value, decimals, unit);
    if (chart.family === 'values') {
      chart.items.forEach((item) => offer(item.full, item.value, text));
    } else {
      chart.items.forEach((item) => offer(item.full, item.box?.q2, text));
    }
  } else {
    chart.items.forEach((item) => offer(item.full, item.count, diveCount));
  }
  return best === null ? null : labelled(best);
}

function labelled({ name, text }: { name: string; text: string }): string {
  return `${binLabel(name)}, ${text}`;
}
