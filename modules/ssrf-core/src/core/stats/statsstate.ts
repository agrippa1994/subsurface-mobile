// AI-generated (Claude)
// Which chart is drawn of which variables, and what can be combined with what: port of
// stats/statsstate.cpp. Every choice may undo others, so that the state is always one that
// can be drawn.

import type {
  StatsChartSubtype,
  StatsChartType,
  StatsFeature,
  StatsOperationName,
  StatsSortMode,
  StatsVariableKind,
} from '../../types/stats-chart';
import type { StatsBinner } from './binners';
import { statsVariables, type StatsVariable } from './statsvariables';

/** What a chart can have on an axis. */
type Axis = 'categorical' | 'continuous' | 'numeric';

type ChartDescription = {
  type: StatsChartType;
  name: string;
  var1: Axis;
  /** Whether the first variable is binned. A second one of category always is. */
  var1Binned: boolean;
  /** Undefined for a chart of one variable. */
  var2?: Axis;
  /** The chart is of an operation over the second variable, such as its mean. */
  hasOperation?: boolean;
  subtypes: readonly StatsChartSubtype[];
  features: readonly StatsFeature[];
};

// In the order in which a chart is proposed.
const CHARTS: readonly ChartDescription[] = [
  {
    type: 'ScatterPlot',
    name: 'Scattergraph',
    var1: 'continuous',
    var1Binned: false,
    var2: 'numeric',
    subtypes: ['Dots'],
    features: ['regression', 'confidence'],
  },
  {
    type: 'HistogramCount',
    name: 'Histogram',
    var1: 'continuous',
    var1Binned: true,
    subtypes: ['Vertical', 'Horizontal'],
    features: ['labels', 'median', 'mean'],
  },
  {
    type: 'HistogramValue',
    name: 'Histogram',
    var1: 'continuous',
    var1Binned: true,
    var2: 'numeric',
    hasOperation: true,
    subtypes: ['Vertical', 'Horizontal'],
    features: ['labels'],
  },
  {
    type: 'HistogramBox',
    name: 'Histogram',
    var1: 'continuous',
    var1Binned: true,
    var2: 'numeric',
    subtypes: ['Box'],
    features: [],
  },
  {
    type: 'HistogramStacked',
    name: 'Histogram',
    var1: 'continuous',
    var1Binned: true,
    var2: 'categorical',
    subtypes: ['VerticalStacked', 'HorizontalStacked'],
    features: ['labels', 'legend'],
  },
  {
    type: 'DiscreteScatter',
    name: 'Categorical',
    var1: 'categorical',
    var1Binned: true,
    var2: 'numeric',
    subtypes: ['Dots'],
    features: ['quartiles'],
  },
  {
    type: 'DiscreteValue',
    name: 'Categorical',
    var1: 'categorical',
    var1Binned: true,
    var2: 'numeric',
    hasOperation: true,
    subtypes: ['Vertical', 'Horizontal'],
    features: ['labels'],
  },
  {
    type: 'DiscreteCount',
    name: 'Categorical',
    var1: 'categorical',
    var1Binned: true,
    subtypes: ['Vertical', 'Horizontal'],
    features: ['labels'],
  },
  {
    type: 'DiscreteBox',
    name: 'Categorical',
    var1: 'categorical',
    var1Binned: true,
    var2: 'numeric',
    subtypes: ['Box'],
    features: [],
  },
  {
    type: 'Pie',
    name: 'Categorical',
    var1: 'categorical',
    var1Binned: true,
    subtypes: ['Pie'],
    features: ['labels', 'legend'],
  },
  {
    type: 'DiscreteBar',
    name: 'Barchart',
    var1: 'categorical',
    var1Binned: true,
    var2: 'categorical',
    subtypes: ['VerticalGrouped', 'VerticalStacked', 'HorizontalGrouped', 'HorizontalStacked'],
    features: ['labels', 'legend'],
  },
];

const SUBTYPE_NAMES: Record<StatsChartSubtype, string> = {
  Vertical: 'vertical',
  VerticalGrouped: 'grouped vertical',
  VerticalStacked: 'stacked vertical',
  Horizontal: 'horizontal',
  HorizontalGrouped: 'grouped horizontal',
  HorizontalStacked: 'stacked horizontal',
  Dots: 'data points',
  Box: 'box-whisker',
  Pie: 'piechart',
};

const OPERATION_NAMES: Record<StatsOperationName, string> = {
  Invalid: 'none',
  Median: 'Median',
  Mean: 'Mean',
  TimeWeightedMean: 'Time-weighted mean',
  Sum: 'Sum',
  Min: 'Minimum',
  Max: 'Maximum',
};

export const SORT_MODES: readonly StatsSortMode[] = ['Bin', 'Count', 'Value'];
export const OPERATIONS = Object.keys(OPERATION_NAMES) as StatsOperationName[];
export const CHART_SUBTYPES = Object.keys(SUBTYPE_NAMES) as StatsChartSubtype[];
export const CHART_TYPES: readonly StatsChartType[] = [
  ...CHARTS.map((chart) => chart.type),
  'Invalid',
];

// Some charts are valid, but not the best: a numeric variable shows more in a histogram than
// as categories. They are offered with a warning, and only chosen by the user.
type Validity = 'good' | 'undesired' | 'invalid';

function axisValidity(kind: StatsVariableKind, isBinned: boolean, axis: Axis, binned: boolean) {
  if (isBinned !== binned) return 'invalid';
  switch (axis) {
    case 'categorical':
      return kind === 'discrete' ? 'good' : 'undesired';
    case 'continuous':
      return kind === 'discrete' ? 'invalid' : 'good';
    case 'numeric':
      return kind === 'numeric' ? 'good' : 'invalid';
  }
}

function chartValidity(chart: ChartDescription, state: StatsState): Validity {
  const { var1, var2 } = state;
  const first = axisValidity(var1.type, state.var1Binner !== null, chart.var1, chart.var1Binned);
  if (first === 'invalid') return 'invalid';
  if (!var2) return chart.var2 ? 'invalid' : first;
  if (!chart.var2) return 'invalid';
  const binned = chart.var2 === 'categorical';
  const second = axisValidity(var2.type, state.var2Binner !== null, chart.var2, binned);
  if (second === 'invalid') return 'invalid';
  if ((state.var2Operation !== 'Invalid') !== !!chart.hasOperation) return 'invalid';
  return first === 'undesired' ? first : second;
}

type ValidChart = { chart: ChartDescription; warning: boolean };

function validCharts(state: StatsState): ValidChart[] {
  const charts: ValidChart[] = [];
  for (const chart of CHARTS) {
    const validity = chartValidity(chart, state);
    if (validity !== 'invalid') charts.push({ chart, warning: validity === 'undesired' });
  }
  return charts;
}

/** What is not discrete can go without a binner, a second variable only if it is numeric. */
function canGoUnbinned(variable: StatsVariable, second: boolean): boolean {
  return second ? variable.type === 'numeric' : variable.type !== 'discrete';
}

/** The binner at an index of `binnerChoices()`, null for none. */
function binnerAt(variable: StatsVariable | null, index: number, second: boolean) {
  if (!variable) return null;
  return variable.binners()[canGoUnbinned(variable, second) ? index - 1 : index] ?? null;
}

/** Keeps a binner that is one of the variable's. Another gives way to none or the first. */
function validBinner(
  binner: StatsBinner | null,
  variable: StatsVariable | null,
  second: boolean,
): StatsBinner | null {
  if (!variable) return null;
  const binners = variable.binners();
  if (binner && binners.includes(binner)) return binner;
  return canGoUnbinned(variable, second) ? null : binners[0];
}

export type Choices = {
  names: string[];
  /** -1 if there is nothing to choose. */
  selected: number;
};

function binnerChoices(
  variable: StatsVariable | null,
  binner: StatsBinner | null,
  second: boolean,
): Choices {
  if (!variable) return { names: [], selected: -1 };
  const binners: (StatsBinner | null)[] = [...variable.binners()];
  if (variable.type === 'discrete') {
    if (binners.length <= 1) return { names: [], selected: -1 };
  } else if (canGoUnbinned(variable, second)) {
    binners.unshift(null);
  }
  return {
    names: binners.map((choice) => choice?.name ?? 'none'),
    selected: binners.indexOf(binner),
  };
}

export class StatsState {
  /** The independent variable. */
  var1: StatsVariable = statsVariables[0];
  /** The dependent one, null for the number of dives. */
  var2: StatsVariable | null = null;
  var1Binner: StatsBinner | null = null;
  var2Binner: StatsBinner | null = null;
  var2Operation: StatsOperationName = 'Invalid';
  type: StatsChartType = 'DiscreteBar';
  subtype: StatsChartSubtype = 'Vertical';
  sortMode: StatsSortMode = 'Bin';
  /** What is drawn beside the data, if the chart can. */
  readonly features: Record<StatsFeature, boolean> = {
    labels: true,
    legend: true,
    median: false,
    mean: false,
    quartiles: true,
    regression: true,
    confidence: true,
  };

  constructor() {
    this.validate(true);
  }

  // --- The choices of the user ---------------------------------------------------------

  setVar1(variable: StatsVariable): void {
    this.var1 = variable;
    this.validate(true);
  }

  setVar2(variable: StatsVariable | null): void {
    this.var2 = variable;
    this.validate(true);
  }

  /** By the index in `binners1()`. */
  setBinner1(index: number): void {
    this.var1Binner = binnerAt(this.var1, index, false);
    // Without bins there has to be a number to plot the first variable against.
    if (!this.var1Binner && this.var2?.type !== 'numeric') {
      this.var2 = statsVariables.find((v) => v !== this.var1 && v.type === 'numeric') ?? null;
    }
    this.validate(false);
  }

  /** By the index in `binners2()`. Rules out an operation. */
  setBinner2(index: number): void {
    this.var2Binner = binnerAt(this.var2, index, true);
    if (this.var2Binner) this.var2Operation = 'Invalid';
    this.validate(false);
  }

  /** Rules out a binner for the second variable. */
  setOperation(operation: StatsOperationName): void {
    this.var2Operation = operation;
    if (operation !== 'Invalid') this.var2Binner = null;
    this.validate(false);
  }

  setSortMode(mode: StatsSortMode): void {
    this.sortMode = mode;
    this.validate(false);
  }

  setChart(type: StatsChartType, subtype: StatsChartSubtype): void {
    this.type = type;
    this.subtype = subtype;
    this.validate(false);
  }

  /**
   * `varChanged`: a variable is new, so a chart that is not recommended for it gives way to one
   * that is. Otherwise the user may have chosen such a chart, and keeps it.
   */
  private validate(varChanged: boolean): void {
    if (this.var1 === this.var2) this.var2 = null;

    this.var1Binner = validBinner(this.var1Binner, this.var1, false);
    if (!this.var1Binner && this.var2?.type !== 'numeric') {
      this.var1Binner = this.var1.binners()[0];
    }
    // The second variable is only binned or operated on within the bins of the first.
    if (!this.var1Binner) {
      this.var2Binner = null;
      this.var2Operation = 'Invalid';
    }
    this.var2Binner = validBinner(this.var2Binner, this.var2, true);
    const operations: readonly string[] = this.var2?.operations ?? [];
    if (!operations.includes(this.var2Operation)) this.var2Operation = 'Invalid';

    const charts = validCharts(this);
    if (charts.length === 0) {
      this.type = 'Invalid';
      return;
    }
    const current = charts.find(({ chart }) => chart.type === this.type);
    const { chart } =
      current && !(varChanged && current.warning)
        ? current
        : (charts.find(({ warning }) => !warning) ?? charts[0]);
    this.type = chart.type;
    if (!chart.subtypes.includes(this.subtype)) this.subtype = chart.subtypes[0];

    if (varChanged) {
      this.sortMode = this.type === 'Pie' && this.var1.type === 'discrete' ? 'Count' : 'Bin';
    }
  }

  // --- What there is to choose -------------------------------------------------------------

  binners1(): Choices {
    return binnerChoices(this.var1, this.var1Binner, false);
  }

  binners2(): Choices {
    return binnerChoices(this.var1Binner && this.var2, this.var2Binner, true);
  }

  charts(): {
    type: StatsChartType;
    subtype: StatsChartSubtype;
    name: string;
    subtypeName: string;
    warning: boolean;
    selected: boolean;
  }[] {
    const charts = validCharts(this);
    // A warning is no help if there is nothing better.
    const hasGood = charts.some(({ warning }) => !warning);
    return charts.flatMap(({ chart: { type, name, subtypes }, warning }) =>
      subtypes.map((subtype) => ({
        type,
        subtype,
        name,
        subtypeName: SUBTYPE_NAMES[subtype],
        warning: warning && hasGood,
        selected: type === this.type && subtype === this.subtype,
      })),
    );
  }

  /** 'Invalid' is none. */
  operations(): { key: StatsOperationName; name: string }[] {
    if (!this.var1Binner || !this.var2?.operations.length) return [];
    const keys: StatsOperationName[] = ['Invalid', ...this.var2.operations];
    return keys.map((key) => ({ key, name: OPERATION_NAMES[key] }));
  }

  sortModes(): { key: StatsSortMode; name: string }[] {
    const byCount = ['DiscreteBar', 'DiscreteCount', 'Pie'].includes(this.type);
    const count = this.type === 'DiscreteValue' ? 3 : byCount ? 2 : 0;
    return SORT_MODES.slice(0, count).map((key) => ({ key, name: key }));
  }

  /** What the chart can have drawn, and whether it is to. */
  chartFeatures(): { key: StatsFeature; on: boolean }[] {
    const keys = CHARTS.find((chart) => chart.type === this.type)?.features ?? [];
    return keys
      .filter((key) => this.var1.type === 'numeric' || (key !== 'median' && key !== 'mean'))
      .map((key) => ({ key, on: this.features[key] }));
  }
}
