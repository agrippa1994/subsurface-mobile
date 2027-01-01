// AI-generated (Claude)
// The configurable statistics (statsChart), see modules/ssrf-core/API.md. The configuration is what
// StatsState holds on the desktop; the app persists it and hands it back, and the core
// rebuild the state from it.

import type { CoreUnitsInput } from './core';
import type { StatsFilter } from './statistics';

export type StatsChartType =
  | 'DiscreteBar'
  | 'DiscreteValue'
  | 'DiscreteCount'
  | 'DiscreteBox'
  | 'DiscreteScatter'
  | 'Pie'
  | 'HistogramCount'
  | 'HistogramValue'
  | 'HistogramBox'
  | 'HistogramStacked'
  | 'ScatterPlot'
  | 'Invalid';

export type StatsChartSubtype =
  | 'Vertical'
  | 'VerticalGrouped'
  | 'VerticalStacked'
  | 'Horizontal'
  | 'HorizontalGrouped'
  | 'HorizontalStacked'
  | 'Dots'
  | 'Box'
  | 'Pie';

export type StatsOperationName =
  | 'Median'
  | 'Mean'
  | 'TimeWeightedMean'
  | 'Sum'
  | 'Min'
  | 'Max'
  | 'Invalid';

export type StatsSortMode = 'Bin' | 'Count' | 'Value';

export type StatsFeature =
  | 'labels'
  | 'legend'
  | 'median'
  | 'mean'
  | 'quartiles'
  | 'regression'
  | 'confidence';

export type StatsChartConfig = {
  /** The variable's name in `stats_variables`. */
  var1: string;
  var2: string | null;
  /** Index into `StatsChartOptions.binners1`, -1 when that list is empty. */
  binner1: number;
  binner2: number;
  operation: StatsOperationName;
  chart: { type: StatsChartType; subtype: StatsChartSubtype };
  sort: StatsSortMode;
  features: Record<StatsFeature, boolean>;
};

/** A partial configuration is completed the way StatsState would. */
export type StatsChartConfigInput = Partial<StatsChartConfig>;

/** One user choice, as StatsState's var1Changed() and friends take it. */
export type StatsChartChange =
  | { kind: 'var1'; value: string }
  | { kind: 'var2'; value: string | null }
  | { kind: 'binner1' | 'binner2'; value: number }
  | { kind: 'operation'; value: StatsOperationName }
  | { kind: 'chart'; value: { type: StatsChartType; subtype: StatsChartSubtype } }
  | { kind: 'sort'; value: StatsSortMode }
  | { kind: 'feature'; value: { key: StatsFeature; on: boolean } };

export type StatsVariableKind = 'discrete' | 'continuous' | 'numeric';

export type StatsVariableOption = { name: string; type: StatsVariableKind; unit: string };

export type StatsChartOption = {
  type: StatsChartType;
  subtype: StatsChartSubtype;
  name: string;
  subtypeName: string;
  /** Valid but not recommended for these variables. */
  warning: boolean;
  selected: boolean;
};

/** Only what the current choices allow: StatsState::getUIState(). */
export type StatsChartOptions = {
  var1: StatsVariableOption[];
  /** Without var1. Null in the configuration is "none". */
  var2: StatsVariableOption[];
  /** Empty when there is nothing to choose. */
  binners1: string[];
  binners2: string[];
  operations: { key: StatsOperationName; name: string }[];
  sorts: { key: StatsSortMode; name: string }[];
  charts: StatsChartOption[];
  features: { key: StatsFeature; on: boolean }[];
};

/** The dives of a bin, counted. */
export type StatsCountAxis = {
  kind: 'count';
  min: number;
  max: number;
  decimals: number;
  unit: string;
};

/** The values of a variable. An axis names its variable, and the app words it. */
export type StatsValueAxis = {
  kind: 'value';
  name: string;
  /** Null when no dive has a value. */
  min: number | null;
  max: number | null;
  decimals: number;
  unit: string;
};

/** The axis the bins are on: a row of names, or a scale on which each bin has bounds. */
export type StatsBinAxis =
  | { kind: 'category'; name: string; unit: string }
  | { kind: 'histogram'; name: string; unit: string; lastLabel: string; lastBound: number };

/** Days since 1970. */
export type StatsDateAxis = { kind: 'date'; name: string; min: number; max: number };

export type StatsAxis = StatsCountAxis | StatsValueAxis | StatsBinAxis | StatsDateAxis;

export type StatsOperationResults = {
  median: number | null;
  mean: number | null;
  timeWeightedMean: number | null;
  sum: number | null;
  min: number | null;
  max: number | null;
};

export type StatsSegment = { count: number; dives: number[] };

export type StatsBox = { min: number; q1: number; q2: number; q3: number; max: number };

export type StatsQuartiles = { q1: number; q2: number; q3: number };

/**
 * One bar, box or column of dots. Positions run along the bin axis: bin numbers around whole
 * numbers for a category axis, the binner's bounds for a histogram.
 */
export type StatsBin = {
  from: number;
  to: number;
  /** The bin alone, for an axis. Empty for a bin without a name. */
  label: string;
  /** With its unit, for a readout. */
  full: string;
  count: number;
  /** Histogram: the tick at `from`, and whether it is worth keeping when thinning. */
  tick?: string;
  prefer?: boolean;
};

export type StatsRegression = {
  a: number;
  b: number;
  r2: number;
  n: number;
  fromX: number;
  toX: number;
  /** The 95% confidence area, empty with two points. */
  band: { x: number; low: number; high: number }[];
};

/** Parallel arrays: thousands of points are cheaper this way than as objects. */
export type StatsPoints = { x: number[]; y: number[]; dives: number[] };

type Binned<ValAxis, Item> = {
  histogram: boolean;
  catAxis: StatsBinAxis;
  valAxis: ValAxis;
  items: (StatsBin & Item)[];
};

/** How many dives each bin has. */
export type StatsCounts = { family: 'counts' } & Binned<StatsCountAxis, {
  /** All dives of the chart's bins, for a percentage. */
  total: number;
  dives: number[];
}> & {
    horizontal: boolean;
    /** Of the variable itself, on the histogram of a numeric one. */
    mean: number | null;
    median: number | null;
  };

/** An operation over a second variable, per bin. */
export type StatsValues = { family: 'values' } & Binned<StatsValueAxis, {
  /** Both null when no dive of the bin has a value. */
  value: number | null;
  operations: StatsOperationResults | null;
  dives: number[];
}> & { horizontal: boolean };

/** The bins of a second variable inside those of the first, in stacks or side by side. */
export type StatsSegments = { family: 'segments' } & Binned<StatsCountAxis, { segments: StatsSegment[] }> & {
    horizontal: boolean;
    stacked: boolean;
    /** The names of the segments, which every item has in this order. */
    series: string[];
  };

/** Positions are cumulative dive counts. */
export type StatsSlice = Omit<StatsBin, 'tick' | 'prefer'> & {
  /** All dives of the pie. */
  total: number;
  dives: number[];
  /** What the slice that holds the small ones is made of. */
  other?: { name: string; count: number }[];
};

export type StatsPie = { family: 'pie'; series: string[]; items: StatsSlice[] };

/** Quartiles and extremes per bin. */
export type StatsBoxes = { family: 'boxes' } & Binned<StatsValueAxis, {
  /** Null when no dive of the bin has a value. */
  box: StatsBox | null;
  dives: number[];
}>;

/** A dot per dive, in columns: the x of a point is the index of its item. */
export type StatsDots = { family: 'dots' } & Binned<StatsValueAxis, {
  quartiles: StatsQuartiles | null;
  dives: number[];
}> & { points: StatsPoints };

/** A dot per dive, over two variables. */
export type StatsScatter = {
  family: 'scatter';
  catAxis: StatsValueAxis | StatsDateAxis;
  valAxis: StatsValueAxis;
  points: StatsPoints;
  /** Null when the fit is not significant. */
  regression: StatsRegression | null;
};

/** Nothing is left to draw. */
export type StatsNothing = { family: 'empty' };

export type StatsChart =
  | StatsCounts
  | StatsValues
  | StatsSegments
  | StatsPie
  | StatsBoxes
  | StatsDots
  | StatsScatter
  | StatsNothing;

export type StatsChartResult = {
  /** Complete, and what the state settled on: persist this one. */
  config: StatsChartConfig;
  options: StatsChartOptions;
  /** How many dives the filter let through. */
  dives: number;
  /** Absent when asked with `plot: false`. */
  chart?: StatsChart;
};

export type StatsChartRequest = {
  config?: StatsChartConfigInput;
  change?: StatsChartChange;
  filter?: StatsFilter;
  /** Units the binners cut and label in. Metric by default. */
  units?: CoreUnitsInput;
  /** False when only the configuration and its options are of interest. */
  plot?: boolean;
};
