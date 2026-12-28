// AI-generated (Claude)
// Charts to hold the presentation against, each with only what a test is about.

import type {
  StatsBin,
  StatsBoxes,
  StatsCountAxis,
  StatsCounts,
  StatsDots,
  StatsNothing,
  StatsPie,
  StatsScatter,
  StatsSegments,
  StatsValueAxis,
  StatsValues,
} from '../../src/models';

export function valueAxis(partial: Partial<StatsValueAxis> = {}): StatsValueAxis {
  return { kind: 'value', name: '', min: 0, max: 1, decimals: 0, unit: '', ...partial };
}

export function countAxis(max: number): StatsCountAxis {
  return { kind: 'count', min: 0, max, decimals: 0, unit: '' };
}

/** A name axis, and bins around whole numbers on it. */
const NAMED = { histogram: false, catAxis: { kind: 'category', name: 'x', unit: '' } } as const;

function bins<Item>(items: Partial<StatsBin & Item>[], blank: Item): (StatsBin & Item)[] {
  return items.map((item, index) => ({
    from: index - 0.5,
    to: index + 0.5,
    label: `b${index}`,
    full: `b${index}`,
    count: 0,
    ...blank,
    ...item,
  }));
}

export function countsChart(
  items: Partial<StatsCounts['items'][number]>[],
  partial: Partial<Omit<StatsCounts, 'items'>> = {},
): StatsCounts {
  const max = Math.max(...items.map((item) => item.count ?? 0));
  return {
    family: 'counts',
    ...NAMED,
    horizontal: false,
    valAxis: countAxis(max),
    mean: null,
    median: null,
    items: bins(items, { total: 0, dives: [] }),
    ...partial,
  };
}

export function valuesChart(
  items: Partial<StatsValues['items'][number]>[],
  axis: Partial<StatsValueAxis>,
): StatsValues {
  return {
    family: 'values',
    ...NAMED,
    horizontal: false,
    valAxis: valueAxis(axis),
    items: bins(items, { value: null, operations: null, dives: [] }),
  };
}

export function segmentsChart(
  series: string[],
  items: Partial<StatsSegments['items'][number]>[],
  partial: Partial<Omit<StatsSegments, 'items'>> = {},
): StatsSegments {
  return {
    family: 'segments',
    ...NAMED,
    horizontal: false,
    stacked: true,
    valAxis: countAxis(10),
    series,
    items: bins(items, { segments: [] }),
    ...partial,
  };
}

export function pieChart(items: StatsPie['items']): StatsPie {
  return { family: 'pie', items, series: items.map((item) => item.label) };
}

export function boxesChart(
  items: Partial<StatsBoxes['items'][number]>[],
  axis: Partial<StatsValueAxis>,
): StatsBoxes {
  return {
    family: 'boxes',
    ...NAMED,
    valAxis: valueAxis(axis),
    items: bins(items, { box: null, dives: [] }),
  };
}

export function dotsChart(
  items: Partial<StatsDots['items'][number]>[],
  points: StatsDots['points'],
  axis: Partial<StatsValueAxis>,
): StatsDots {
  return {
    family: 'dots',
    ...NAMED,
    valAxis: valueAxis(axis),
    items: bins(items, { quartiles: null, dives: [] }),
    points,
  };
}

export function scatterChart(partial: Partial<StatsScatter> = {}): StatsScatter {
  return {
    family: 'scatter',
    catAxis: valueAxis(),
    valAxis: valueAxis(),
    points: { x: [], y: [], dives: [] },
    regression: null,
    ...partial,
  };
}

export const EMPTY_CHART: StatsNothing = { family: 'empty' };
