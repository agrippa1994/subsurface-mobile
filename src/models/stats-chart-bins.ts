// AI-generated (Claude)
// What the bins of a statistics chart are called.
//
// The core names them in English, with a decimal point (stats/statsvariables.cpp). They are
// put into the app's words once, where a chart comes in: its rows, legend, axis and readouts
// are all made of the chart, and name no bin themselves.

import type { StatsBin, StatsChart, StatsChartResult } from './index';
import { weekdayName } from './date-format';
import { computerModel } from './dive-computers';
import { unitText } from './stats-chart-words';
import { decimals, t } from '@/i18n';

/** The bins of upstream's own lists, by variable, where the app has other words for them. */
const WORDS: Readonly<Record<string, Readonly<Record<string, () => string>>>> = {
  'Dive mode': {
    'Open circuit': () => t('diveComputers.mode.openCircuit'),
    Freedive: () => t('diveComputers.mode.freedive'),
  },
  'Gas type': {
    Air: () => t('units.gas.air'),
    Oxygen: () => t('units.gas.oxygen'),
    'Hypoxic Trimix': () => t('stats.bin.hypoxicTrimix'),
    'Normoxic Trimix': () => t('stats.bin.normoxicTrimix'),
    'Hyperoxic Trimix': () => t('stats.bin.hyperoxicTrimix'),
  },
  'Day of week': Object.fromEntries(
    ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(
      (name, day) => [name, () => weekdayName(day)],
    ),
  ),
};

/** Upstream's rating and visibility bins are a row of star emoji. */
const STAR = /\u{1F31F}/gu;

/**
 * A bin of `variable`, as the app writes it. The variable tells which words are the core's:
 * a tag or a dive site may be called "Open circuit" too, and what a diver wrote stays.
 */
function binName(variable: string, label: string): string {
  if (label.trim() === '') {
    return t('stats.notSet');
  }
  switch (variable) {
    case 'Rating':
    case 'Visibility':
      return t('stats.stars', { count: label.match(STAR)?.length ?? 0 });
    case 'SAC':
      return decimals(unitText(label));
    case 'NDL / Deco time':
      return label.replace('Deco', t('stats.bin.deco'));
    case 'Dive computer':
      return computerModel(label);
    default:
      return WORDS[variable]?.[label]?.() ?? label;
  }
}

function withNames<Chart extends { items: Pick<StatsBin, 'label' | 'full' | 'tick'>[] }>(
  chart: Chart,
  name: (label: string) => string,
): Chart {
  const items = chart.items.map((item) => ({
    ...item,
    label: name(item.label),
    full: name(item.full),
    ...(item.tick !== undefined && { tick: name(item.tick) }),
  }));
  return { ...chart, items };
}

function wordChart(chart: StatsChart, var1: string, var2: string): StatsChart {
  if (!('items' in chart)) {
    return chart;
  }
  const first = (label: string) => binName(var1, label);
  const named = withNames(chart, first);
  switch (named.family) {
    case 'segments':
      return { ...named, series: named.series.map((label) => binName(var2, label)) };
    case 'pie': {
      const items = named.items.map((slice) => {
        if (!slice.other) {
          return slice;
        }
        const label = t('stats.otherSlice', { count: slice.other.length });
        const other = slice.other.map(({ name, count }) => ({ name: first(name), count }));
        return { ...slice, label, full: label, other };
      });
      return { ...named, items, series: items.map(({ label }) => label) };
    }
    default:
      return named;
  }
}

/** What the core made of a configuration, with its chart in the app's words. */
export function chartInWords(result: StatsChartResult): StatsChartResult {
  const { chart, config } = result;
  return chart ? { ...result, chart: wordChart(chart, config.var1, config.var2 ?? '') } : result;
}
