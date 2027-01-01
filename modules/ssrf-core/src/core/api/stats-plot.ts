// AI-generated (Claude)
// The data half of the desktop's statistics charts: bins, axes and items for the app to draw.
// Port of bindings/stats-plot.cpp, which has it from StatsView::plot*Chart() in
// stats/statsview.cpp and from stats/*series.cpp.

import type {
  StatsBin,
  StatsBinAxis,
  StatsChart,
  StatsCountAxis,
  StatsOperationResults,
  StatsPie,
  StatsPoints,
  StatsRegression,
  StatsSegment,
  StatsValueAxis,
} from '../../types/stats-chart';
import type { Dive } from '../model';
import { idiv } from '../numeric';
import {
  applyOperations,
  binned,
  quartilesOf,
  scatterOf,
  valuesOf,
  type Operation,
  type OperationResults,
  type ScatterItem,
} from '../stats/aggregate';
import type { Bin, BinValue, StatsBinner } from '../stats/binners';
import type { StatsState } from '../stats/statsstate';
import type { StatsVariable } from '../stats/statsvariables';

const EMPTY: StatsChart = { family: 'empty' };

/** JSON has no NaN. */
const number = (value: number): number | null => (Number.isFinite(value) ? value : null);
const idsOf = (dives: readonly Dive[]): number[] => dives.map((dive) => dive.id);

// --- Axes ---------------------------------------------------------------------------------

const countAxis = (max: number): StatsCountAxis => ({
  kind: 'count',
  min: 0,
  max,
  decimals: 0,
  unit: '',
});

const valueAxis = (variable: StatsVariable, min: number, max: number): StatsValueAxis => ({
  kind: 'value',
  name: variable.name,
  min: number(min),
  max: number(max),
  decimals: variable.decimals(),
  unit: variable.unitSymbol(),
});

/** What a value axis spans: 0 to 0 without a value. */
function extentOf(values: Iterable<number>): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return min <= max ? { min, max } : { min: 0, max: 0 };
}

/**
 * The first variable and its bins. In a histogram they have bounds on a scale, otherwise they
 * are a row of names.
 */
class Category {
  private readonly scale;

  constructor(
    private readonly variable: StatsVariable,
    readonly binner: StatsBinner,
    readonly histogram: boolean,
  ) {
    this.scale = histogram ? binner.scale : undefined;
  }

  axis(bins: readonly { bin: Bin }[]): StatsBinAxis {
    const { name } = this.variable;
    const unit = this.binner.unitSymbol;
    if (!this.scale) return { kind: 'category', name, unit };
    const last = bins[bins.length - 1].bin as number;
    return {
      kind: 'histogram',
      name,
      unit,
      lastLabel: this.scale.formatUpperBound(last),
      lastBound: this.scale.upperBound(last),
    };
  }

  /** What every bar, box and column of dots has: its place on that axis, a name and a count. */
  item(bin: Bin, index: number, count: number): StatsBin {
    const item = {
      label: this.binner.format(bin),
      full: this.binner.formatWithUnit(bin),
      count,
    };
    if (!this.scale) return { ...item, from: index - 0.5, to: index + 0.5 };
    const at = bin as number;
    return {
      ...item,
      from: this.scale.lowerBound(at),
      to: this.scale.upperBound(at),
      tick: this.scale.formatLowerBound(at),
      prefer: this.scale.preferBin(at),
    };
  }
}

// --- Bars -----------------------------------------------------------------------------------

/** The bins of the first variable with their dives, by count if the state says so. */
function divesByBin(
  state: StatsState,
  category: Category,
  dives: readonly Dive[],
): BinValue<Dive[]>[] {
  const bins = category.binner.binDives(dives, category.histogram);
  return !category.histogram && state.sortMode === 'Count'
    ? bins.sort((a, b) => b.value.length - a.value.length)
    : bins;
}

const isHorizontal = (state: StatsState): boolean => state.subtype.startsWith('Horizontal');

function plotCounts(state: StatsState, category: Category, dives: readonly Dive[]): StatsChart {
  const bins = divesByBin(state, category, dives);
  if (bins.length === 0) return EMPTY;
  const counts = bins.map(({ value }) => value.length);
  const total = counts.reduce((sum, count) => sum + count, 0);
  const { var1 } = state;
  const marked = category.histogram && var1.type === 'numeric';
  const values = marked ? applyOperations(var1.measure, dives) : undefined;
  return {
    family: 'counts',
    horizontal: isHorizontal(state),
    histogram: category.histogram,
    catAxis: category.axis(bins),
    valAxis: countAxis(extentOf(counts).max),
    items: bins.map(({ bin, value }, index) => ({
      ...category.item(bin, index, value.length),
      total,
      dives: idsOf(value),
    })),
    mean: values ? number(values.Mean) : null,
    median: values ? number(values.Median) : null,
  };
}

const operationsJson = (results: OperationResults): StatsOperationResults => ({
  median: number(results.Median),
  mean: number(results.Mean),
  timeWeightedMean: number(results.TimeWeightedMean),
  sum: number(results.Sum),
  min: number(results.Min),
  max: number(results.Max),
});

function plotValues(
  state: StatsState,
  category: Category,
  variable: StatsVariable,
  dives: readonly Dive[],
): StatsChart {
  const { histogram, binner } = category;
  const operation = state.var2Operation as Operation;
  const bins = binned(
    binner,
    dives,
    histogram,
    (ofBin) => applyOperations(variable.measure, ofBin),
    (results) => results.dives.length === 0,
  );
  if (bins.length === 0) return EMPTY;
  if (state.sortMode === 'Count') {
    bins.sort((a, b) => b.value.dives.length - a.value.dives.length);
  } else if (state.sortMode === 'Value') {
    // A mean over no time at all is not a number, and comes last.
    const rank = (bin: (typeof bins)[number]) => number(bin.value[operation]) ?? Infinity;
    bins.sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0));
  }
  const { min, max } = extentOf(
    bins.filter(({ value }) => value.dives.length > 0).map(({ value }) => value[operation]),
  );
  return {
    family: 'values',
    horizontal: isHorizontal(state),
    histogram,
    catAxis: category.axis(bins),
    // Starts at 0. Only a histogram reaches below it, when the values do.
    valAxis: valueAxis(variable, histogram ? Math.min(0, min) : 0, max),
    items: bins.map(({ bin, value }, index) => {
      const isEmpty = value.dives.length === 0;
      return {
        ...category.item(bin, index, value.dives.length),
        value: isEmpty ? null : number(value[operation]),
        operations: isEmpty ? null : operationsJson(value),
        dives: idsOf(value.dives),
      };
    }),
  };
}

/** The bins of the second variable within those of the first. */
function plotSegments(
  state: StatsState,
  category: Category,
  binner: StatsBinner,
  dives: readonly Dive[],
): StatsChart {
  const bins = divesByBin(state, category, dives);
  if (bins.length === 0) return EMPTY;
  const inner = bins.map(
    ({ value }) => new Map(binner.binDives(value, false).map((part) => [part.bin, part.value])),
  );
  // Each has segments of its own, and every item shows all there are.
  const series = [...new Set(inner.flatMap((parts) => [...parts.keys()]))].sort(binner.compare);
  const items = bins.map(({ bin }, index) => {
    const segments: StatsSegment[] = series.map((part) => {
      const ofPart = inner[index].get(part) ?? [];
      return { count: ofPart.length, dives: idsOf(ofPart) };
    });
    const count = segments.reduce((sum, segment) => sum + segment.count, 0);
    return { ...category.item(bin, index, count), segments };
  });
  const stacked = category.histogram || state.subtype.endsWith('Stacked');
  const heights = items.flatMap((item) =>
    stacked ? [item.count] : item.segments.map((segment) => segment.count),
  );
  return {
    family: 'segments',
    horizontal: isHorizontal(state),
    histogram: category.histogram,
    stacked,
    catAxis: category.axis(bins),
    valAxis: countAxis(extentOf(heights).max),
    series: series.map((part) => binner.formatWithUnit(part)),
    items,
  };
}

// --- Pie --------------------------------------------------------------------------------------

const SMALLEST_SLICE_PERCENT = 5;
const MIN_SLICES = 5;

/** How many of the slices, largest first, are shown by themselves and not among the others. */
function slicesToShow(counts: readonly number[], total: number): number {
  const small = counts.findIndex((count) => idiv(count * 100, total) < SMALLEST_SLICE_PERCENT);
  let shown = small < 0 ? counts.length : small;
  let covered = counts.slice(0, shown).reduce((sum, count) => sum + count, 0);
  while (shown < counts.length && covered * 2 < total && shown < MIN_SLICES) {
    covered += counts[shown];
    shown += 1;
  }
  // No use in a list of one.
  return counts.length - shown === 1 ? counts.length : shown;
}

function plotPie(state: StatsState, binner: StatsBinner, dives: readonly Dive[]): StatsChart {
  const bins = binner.binDives(dives, false).map(({ bin, value }, index) => ({
    index,
    name: binner.formatWithUnit(bin),
    dives: value,
  }));
  if (bins.length === 0) return EMPTY;
  const total = bins.reduce((sum, bin) => sum + bin.dives.length, 0);
  bins.sort((a, b) => b.dives.length - a.dives.length || a.index - b.index);
  const shown = slicesToShow(
    bins.map((bin) => bin.dives.length),
    total,
  );
  const slices = bins.slice(0, shown);
  const others = bins.slice(shown);
  if (state.sortMode === 'Bin') {
    slices.sort((a, b) => a.index - b.index);
    others.sort((a, b) => a.index - b.index);
  }

  const items: StatsPie['items'] = [];
  let from = 0;
  const add = (name: string, count: number, ofSlice: readonly Dive[]) => {
    const item = { label: name, full: name, from, to: from + count, count, total };
    items.push({ ...item, dives: idsOf(ofSlice) });
    from += count;
  };
  for (const slice of slices) add(slice.name, slice.dives.length, slice.dives);
  if (others.length > 0) {
    // A dive with two buddies is in two of those bins, and one row of a list.
    const inOthers = new Set(others.flatMap((bin) => bin.dives));
    add(
      `other (${others.length} items)`,
      total - from,
      dives.filter((dive) => inOthers.has(dive)),
    );
    items[items.length - 1].other = others.map((bin) => ({
      name: bin.name,
      count: bin.dives.length,
    }));
  }
  return { family: 'pie', series: items.map((item) => item.label), items };
}

// --- Boxes and dots -----------------------------------------------------------------------

function plotBoxes(
  category: Category,
  variable: StatsVariable,
  dives: readonly Dive[],
): StatsChart {
  const bins = binned(
    category.binner,
    dives,
    category.histogram,
    (ofBin) => quartilesOf(valuesOf(variable.measure, ofBin)),
    (quartiles) => quartiles.dives.length === 0,
  );
  if (bins.length === 0) return EMPTY;
  const { min, max } = extentOf(bins.flatMap(({ value }) => [value.min, value.max]));
  return {
    family: 'boxes',
    histogram: category.histogram,
    catAxis: category.axis(bins),
    valAxis: valueAxis(variable, min, max),
    items: bins.map(({ bin, value: { dives: ofBin, ...box } }, index) => ({
      ...category.item(bin, index, ofBin.length),
      dives: idsOf(ofBin),
      box: ofBin.length > 0 ? box : null,
    })),
  };
}

function plotDots(category: Category, variable: StatsVariable, dives: readonly Dive[]): StatsChart {
  const bins = binned(
    category.binner,
    dives,
    false,
    (ofBin) => valuesOf(variable.measure, ofBin),
    (values) => values.length === 0,
  );
  if (bins.length === 0) return EMPTY;
  const points: StatsPoints = { x: [], y: [], dives: [] };
  const items = bins.map(({ bin, value }, index) => {
    for (const { v, d } of value) {
      points.x.push(index);
      points.y.push(v);
      points.dives.push(d.id);
    }
    const { q1, q2, q3, dives: ofBin } = quartilesOf(value);
    return {
      ...category.item(bin, index, value.length),
      dives: idsOf(ofBin),
      quartiles: { q1, q2, q3 },
    };
  });
  const { min, max } = extentOf(points.y);
  return {
    family: 'dots',
    histogram: false,
    catAxis: category.axis(bins),
    valAxis: valueAxis(variable, min, max),
    points,
    items,
  };
}

// --- Scatter ------------------------------------------------------------------------------

// Student's t for a confidence of 95%, by degrees of freedom.
const T_VALUES = [
  12.709, 4.303, 3.182, 2.776, 2.571, 2.447, 2.201, 2.12, 2.08, 2.056, 2.021, 1.96, 1.96,
];
const T_DEGREES = [1, 2, 3, 4, 5, 6, 11, 16, 21, 26, 40, 100, 100000];

/** Whether the slope differs from none by more than chance. */
function isLinearRegression(n: number, cov: number, sx2: number, sy2: number): boolean {
  if (n <= 2) return n === 2;
  const df = n - 2;
  const t = cov / sx2 / Math.sqrt((sy2 - (cov * cov) / sx2) / df / sx2);
  for (let i = T_VALUES.length - 2; i >= 0; i -= 1) {
    if (df >= T_DEGREES[i]) {
      const step = T_VALUES[i] - T_VALUES[i + 1];
      const limit = T_VALUES[i] - (step * (df - T_DEGREES[i])) / (T_DEGREES[i + 1] - T_DEGREES[i]);
      return Math.abs(t) >= limit;
    }
  }
  return true;
}

const BAND_POINTS = 51;

/**
 * The line through the points and the area it lies in with a confidence of 95%. Null if the
 * fit is not significant, or all points have the same x.
 */
export function regressionOf(points: readonly ScatterItem[]): StatsRegression | null {
  const n = points.length;
  if (n < 2) return null;
  let averageX = 0;
  let averageY = 0;
  for (const { x, y } of points) {
    averageX += x;
    averageY += y;
  }
  averageX /= n;
  averageY /= n;

  let cov = 0;
  let sx2 = 0;
  let sy2 = 0;
  for (const { x, y } of points) {
    cov += (x - averageX) * (y - averageY);
    sx2 += (x - averageX) * (x - averageX);
    sy2 += (y - averageY) * (y - averageY);
  }
  if (Math.abs(sx2) < 1e-10 || !isLinearRegression(n, cov, sx2, sy2)) return null;

  const a = cov / sx2;
  const b = averageY - a * averageX;
  let res2 = 0;
  for (const { x, y } of points) res2 += (y - a * x - b) * (y - a * x - b);
  const r2 = sy2 > 0 ? 1.0 - res2 / sy2 : 1.0;

  const fromX = points[0].x;
  const toX = points[n - 1].x;
  const band: StatsRegression['band'] = [];
  for (let i = 0; n > 2 && i < BAND_POINTS; i += 1) {
    const x = ((toX - fromX) / (BAND_POINTS - 1)) * i + fromX;
    const spread = 1.0 / n + ((((x - averageX) * (x - averageX)) / (n - 1)) * (n - 2)) / sx2;
    const half = 1.96 * Math.sqrt((res2 / (n - 2)) * spread);
    band.push({ x, low: a * x + b - half, high: a * x + b + half });
  }
  return { a, b, r2, n, fromX, toX, band };
}

function plotScatter(x: StatsVariable, y: StatsVariable, dives: readonly Dive[]): StatsChart {
  const points = scatterOf(x.measure, y.measure, dives);
  if (points.length === 0) return EMPTY;
  const from = points[0].x;
  const to = points[points.length - 1].x;
  const ys = points.map((point) => point.y);
  const { min, max } = extentOf(ys);
  return {
    family: 'scatter',
    catAxis:
      x.type === 'continuous'
        ? { kind: 'date', name: x.name, min: from, max: to }
        : valueAxis(x, from, to),
    valAxis: valueAxis(y, min, max),
    points: { x: points.map((point) => point.x), y: ys, dives: points.map(({ d }) => d.id) },
    regression: regressionOf(points),
  };
}

// --- All of them ----------------------------------------------------------------------------

/** What the state says, over these dives. */
export function plotStatsChart(state: StatsState, dives: readonly Dive[]): StatsChart {
  const { type, var1, var2, var1Binner, var2Binner } = state;
  // The one chart without bins.
  if (type === 'ScatterPlot') return var2 ? plotScatter(var1, var2, dives) : EMPTY;
  if (!var1Binner) return EMPTY;

  const category = new Category(var1, var1Binner, type.startsWith('Histogram'));
  switch (type) {
    case 'DiscreteCount':
    case 'HistogramCount':
      return plotCounts(state, category, dives);
    case 'Pie':
      return plotPie(state, var1Binner, dives);
    case 'DiscreteBar':
    case 'HistogramStacked':
      return var2Binner ? plotSegments(state, category, var2Binner, dives) : EMPTY;
    case 'DiscreteValue':
    case 'HistogramValue':
      return var2 ? plotValues(state, category, var2, dives) : EMPTY;
    case 'DiscreteBox':
    case 'HistogramBox':
      return var2 ? plotBoxes(category, var2, dives) : EMPTY;
    case 'DiscreteScatter':
      return var2 ? plotDots(category, var2, dives) : EMPTY;
    case 'Invalid':
      return EMPTY;
  }
}
