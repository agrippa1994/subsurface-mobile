// AI-generated (Claude)
// Presentation of the configurable statistics.
//
// Every number comes from `statsChart`, and through it from the desktop's
// stats/statsvariables.cpp; which choices exist comes from its stats/statsstate.cpp.
// This file decides what to call them, on a phone. The rest of the presentation is beside
// it: the presets (stats-chart-config.ts), series past the eighth colour (-series.ts), the
// rows (-rows.ts), readouts and what VoiceOver says (-readout.ts), geometry (-layout.ts).

import type {
  StatsChart,
  StatsChartChange,
  StatsChartConfig,
  StatsChartOption,
  StatsChartOptions,
  StatsChartSubtype,
  StatsChartType,
  StatsFeature,
  StatsOperationName,
  StatsSortMode,
  StatsVariableOption,
} from './index';
import { formatDayNumber, shortMonthName } from './date-format';
import { t } from '@/i18n';

// --- Names ---------------------------------------------------------------------

/** Upstream's rating and visibility bins are a row of star emoji. */
const STAR = /\u{1F31F}/gu;

/** A bin as it is written and read: upstream leaves an unnamed one empty. */
export function binLabel(label: string): string {
  const stars = label.match(STAR)?.length ?? 0;
  if (stars > 0) {
    return t('stats.stars', { count: stars });
  }
  return label.trim() === '' ? t('stats.notSet') : label;
}

export function diveCount(n: number): string {
  return t('common.diveCount', { count: n });
}

/**
 * Upstream's variable names are its identifiers too (the configuration stores
 * them), so they stay as they are and only what is shown is translated. A name a
 * submodule bump adds reads as upstream wrote it.
 */
const VARIABLE_KEYS = {
  Date: 'date',
  'Month of year': 'monthOfYear',
  'Day of week': 'dayOfWeek',
  'Dive #': 'diveNumber',
  'Max. Depth': 'maxDepth',
  'Mean Depth': 'meanDepth',
  Duration: 'duration',
  'NDL / Deco time': 'ndlDeco',
  SAC: 'sac',
  'Gas type': 'gasType',
  'O₂ (max)': 'o2Max',
  'O₂ (bottom gas)': 'o2Bottom',
  'He (max)': 'heMax',
  'Water temperature': 'waterTemperature',
  'Air temperature': 'airTemperature',
  Visibility: 'visibility',
  Rating: 'rating',
  People: 'people',
  Buddies: 'buddies',
  'Dive guides': 'diveGuides',
  'Dive site': 'diveSite',
  'Dive trip': 'diveTrip',
  Tags: 'tags',
  'Dive mode': 'diveMode',
  'Suit type': 'suitType',
  'Cylinder type': 'cylinderType',
  Weight: 'weight',
  Weightsystem: 'weightsystem',
  'Dive computer': 'diveComputer',
} as const;

/** A statistics variable as it is shown: "Max. Depth" reads "Max. Tiefe" in German. */
export function variableLabel(name: string): string {
  const key = (VARIABLE_KEYS as Record<string, (typeof VARIABLE_KEYS)[keyof typeof VARIABLE_KEYS]>)[name];
  return key ? t(`stats.variable.${key}`) : name;
}

/** Upstream's value labels: "%L1" with the variable's decimals. */
export function formatStat(value: number, decimals: number, unit = ''): string {
  const text = value.toFixed(Math.max(0, decimals));
  return unit ? `${text} ${unit}` : text;
}

/** A share of all dives, or nothing without any. */
export function percent(count: number, total: number): string {
  return total > 0 ? `${((count * 100) / total).toFixed(1)}%` : '';
}

/** A date axis counts days since 1970, as upstream's date variable does. */
export function formatDay(days: number): string {
  return formatDayNumber(days);
}

export function monthYear(days: number): { month: string; year: number } {
  const date = new Date(days * 86400 * 1000);
  return { month: shortMonthName(date.getUTCMonth() + 1), year: date.getUTCFullYear() };
}

// --- The variable pickers -----------------------------------------------------------

export type VariableGroup = { title: string; variables: StatsVariableOption[] };

/**
 * Twenty-nine variables are a lot for a phone in one list, so they come in groups. The
 * names are upstream's, and the order within a group follows `stats_variables`; a
 * variable a submodule bump adds lands in Other rather than getting lost.
 */
const GROUPS: { title: () => string; names: string[] }[] = [
  { title: () => t('stats.group.when'), names: ['Date', 'Month of year', 'Day of week', 'Dive #'] },
  { title: () => t('stats.group.depthTime'), names: ['Max. Depth', 'Mean Depth', 'Duration', 'NDL / Deco time'] },
  { title: () => t('stats.group.airGas'), names: ['SAC', 'Gas type', 'O₂ (max)', 'O₂ (bottom gas)', 'He (max)'] },
  { title: () => t('stats.group.conditions'), names: ['Water temperature', 'Air temperature', 'Visibility', 'Rating'] },
  { title: () => t('stats.group.people'), names: ['People', 'Buddies', 'Dive guides'] },
  { title: () => t('stats.group.place'), names: ['Dive site', 'Dive trip', 'Tags'] },
  {
    title: () => t('stats.group.equipment'),
    names: ['Dive mode', 'Suit type', 'Cylinder type', 'Weight', 'Weightsystem', 'Dive computer'],
  },
];

export function groupVariables(variables: readonly StatsVariableOption[]): VariableGroup[] {
  const byName = new Map(variables.map((variable) => [variable.name, variable]));
  const out: VariableGroup[] = [];
  const placed = new Set<string>();
  for (const group of GROUPS) {
    const members = group.names.flatMap((name) => {
      const variable = byName.get(name);
      if (variable) {
        placed.add(name);
      }
      return variable ? [variable] : [];
    });
    if (members.length > 0) {
      out.push({ title: group.title(), variables: members });
    }
  }
  const rest = variables.filter((variable) => !placed.has(variable.name));
  if (rest.length > 0) {
    out.push({ title: t('stats.group.other'), variables: rest });
  }
  return out;
}

/** Variables a dive can hold several values of: a dive counts once per value. */
const SEVERAL_PER_DIVE = new Set([
  'People',
  'Buddies',
  'Dive guides',
  'Tags',
  'Gas type',
  'Weightsystem',
  'Cylinder type',
  'Dive computer',
]);

/**
 * First variables whose bins are names, as many as there are names: these read better
 * as rows than as a row of columns no label fits under. Short fixed lists such as
 * Month of year or Dive mode are fine standing up.
 */
const MANY_NAMES = new Set([
  ...SEVERAL_PER_DIVE,
  'Dive site',
  'Dive trip',
  'Suit type',
]);

/** The horizontal form of a chart, for when that is the better fit on a phone. */
const HORIZONTAL: Partial<Record<StatsChartSubtype, StatsChartSubtype>> = {
  Vertical: 'Horizontal',
  VerticalGrouped: 'HorizontalGrouped',
  VerticalStacked: 'HorizontalStacked',
};

/**
 * After a change of variable: StatsState keeps the subtype it had if it still can, and
 * that is a vertical one to begin with. If the new variable is a list of names and a
 * horizontal form is on offer, this returns it, so a chart of 80 dive sites does not
 * open as 80 columns. The user can still choose otherwise, and a change of anything
 * else leaves the form alone.
 */
export function phoneFriendlyChart(
  change: StatsChartChange,
  config: StatsChartConfig,
  options: StatsChartOptions,
): { type: StatsChartType; subtype: StatsChartSubtype } | null {
  if (change.kind !== 'var1' && change.kind !== 'var2') {
    return null;
  }
  if (!MANY_NAMES.has(config.var1)) {
    return null;
  }
  const horizontal = HORIZONTAL[config.chart.subtype];
  if (!horizontal) {
    return null;
  }
  return options.charts.some((c) => c.type === config.chart.type && c.subtype === horizontal)
    ? { type: config.chart.type, subtype: horizontal }
    : null;
}

// --- The builder's words ------------------------------------------------------------

/** The first binner of a continuous variable is upstream's "none": a value per dive. */
export function binnerLabel(name: string): string {
  if (name === 'none') {
    return t('stats.binner.none');
  }
  // Upstream's own words: "in 5 m steps", "In 10% steps", "in hours", "Yearly".
  const steps = /^in (.+) steps$/i.exec(name);
  if (steps) {
    return t('stats.binner.steps', { size: steps[1] });
  }
  switch (name) {
    case 'in hours':
      return t('stats.binner.hours');
    case 'Yearly':
      return t('stats.binner.yearly');
    case 'Quarterly':
      return t('stats.binner.quarterly');
    case 'Monthly':
      return t('stats.binner.monthly');
    case 'NDL / Deco bins':
      return t('stats.binner.ndlDeco');
    default:
      return name.replace(/^in /, 'In ');
  }
}

/** The second variable's binners, where "none" means something else. */
export function secondBinnerLabel(name: string): string {
  return name === 'none' ? t('stats.binner.noSteps') : binnerLabel(name);
}

const OPERATION_KEYS = {
  Invalid: 'invalid',
  Median: 'median',
  Mean: 'mean',
  TimeWeightedMean: 'timeWeightedMean',
  Sum: 'sum',
  Min: 'min',
  Max: 'max',
} as const satisfies Record<StatsOperationName, string>;

export function operationLabel(key: StatsOperationName): string {
  return t(`stats.operation.${OPERATION_KEYS[key]}`);
}

const SORT_KEYS = {
  Bin: 'bin',
  Count: 'count',
  Value: 'value',
} as const satisfies Record<StatsSortMode, string>;

export function sortLabel(key: StatsSortMode): string {
  return t(`stats.sort.${SORT_KEYS[key]}`);
}

export function featureLabel(key: StatsFeature): string {
  return t(`stats.feature.${key}`);
}

/** A chart in the picker, by what it looks like. */
export function chartOptionLabel(option: StatsChartOption): string {
  const form = chartFormName(option.type, option.subtype);
  return option.warning ? t('stats.form.notIdeal', { form }) : form;
}

function chartFormName(type: StatsChartType, subtype: StatsChartSubtype): string {
  switch (type) {
    case 'ScatterPlot':
      return t('stats.form.scatter');
    case 'Pie':
      return t('stats.form.pie');
    case 'DiscreteScatter':
      return t('stats.form.dotsPerGroup');
    case 'DiscreteBox':
      return t('stats.form.boxPerGroup');
    case 'HistogramBox':
      return t('stats.form.boxOnScale');
    case 'HistogramCount':
    case 'HistogramValue':
      return subtype === 'Horizontal' ? t('stats.form.histogramRows') : t('stats.form.histogram');
    case 'HistogramStacked':
      return subtype === 'HorizontalStacked' ? t('stats.form.stackedHistogramRows') : t('stats.form.stackedHistogram');
    default:
      break;
  }
  switch (subtype) {
    case 'VerticalGrouped':
      return t('stats.form.groupedColumns');
    case 'VerticalStacked':
      return t('stats.form.stackedColumns');
    case 'HorizontalGrouped':
      return t('stats.form.groupedRows');
    case 'HorizontalStacked':
      return t('stats.form.stackedRows');
    case 'Horizontal':
      return t('stats.form.rows');
    default:
      return t('stats.form.columns');
  }
}

export function chartOptionKey(option: { type: StatsChartType; subtype: StatsChartSubtype }): string {
  return `${option.type}/${option.subtype}`;
}

// --- What the chart shows, in plain words ---------------------------------------------

/** A date binned per year reads "year" rather than "Date group". */
function binWord(config: StatsChartConfig, options?: StatsChartOptions | null): string | null {
  const binner = options?.binners1[config.binner1];
  if (config.var1 !== 'Date' || !binner) {
    return null;
  }
  switch (binner) {
    case 'Yearly':
      return t('stats.period.year');
    case 'Quarterly':
      return t('stats.period.quarter');
    case 'Monthly':
      return t('stats.period.month');
    default:
      return null;
  }
}

/** "Dives by Dive site", "Median SAC by year": the screen's headline. */
export function chartHeadline(config: StatsChartConfig, options?: StatsChartOptions | null): string {
  const { operation } = config;
  const var1 = binWord(config, options) ?? variableLabel(config.var1);
  const var2 = config.var2 === null ? '' : variableLabel(config.var2);
  switch (config.chart.type) {
    case 'ScatterPlot':
      return t('stats.headline.against', { var1, var2 });
    case 'DiscreteValue':
    case 'HistogramValue':
      return t('stats.headline.operation', { operation: operationLabel(operation), var1, var2 });
    case 'DiscreteBox':
    case 'HistogramBox':
    case 'DiscreteScatter':
      return t('stats.headline.by', { var1, var2 });
    case 'DiscreteBar':
    case 'HistogramStacked':
      return t('stats.headline.divesByTwo', { var1, var2 });
    case 'Pie':
      return t('stats.headline.share', { var1 });
    default:
      return t('stats.headline.dives', { var1 });
  }
}

/**
 * What the current choices will draw, for someone who has not seen this kind of chart
 * before. It says what a mark is and how it is cut: this and the options are all the
 * builder has to go on, so nothing here looks at the data, except the regression.
 */
export function chartDescription(
  config: StatsChartConfig,
  chart?: StatsChart,
  options?: StatsChartOptions | null,
): string {
  const var1 = variableLabel(config.var1);
  const var2 = config.var2 === null ? '' : variableLabel(config.var2);
  const period = binWord(config, options);
  const group = period ?? t('stats.describe.group', { var1 });
  const several = SEVERAL_PER_DIVE.has(config.var1)
    ? ` ${config.var1 === 'People' ? t('stats.describe.severalPeople') : t('stats.describe.severalValues')}`
    : '';
  switch (config.chart.type) {
    case 'ScatterPlot': {
      const parts = [t('stats.describe.scatter', { var1, var2 })];
      if (chart?.family !== 'scatter') {
        return parts[0];
      }
      if (chart.regression && (config.features.regression || config.features.confidence)) {
        const percent = Math.round(chart.regression.r2 * 100);
        parts.push(
          config.features.regression
            ? t('stats.describe.trendLine', { percent })
            : t('stats.describe.trendBand', { percent }),
        );
      } else if (chart.regression === null) {
        parts.push(t('stats.describe.noTrend'));
      }
      return parts.join(' ');
    }
    case 'DiscreteValue':
    case 'HistogramValue':
      return t('stats.describe.value', { operation: operationPhrase(config.operation), var2, group });
    case 'DiscreteBox':
    case 'HistogramBox':
      return t('stats.describe.box', { var2, group });
    case 'DiscreteScatter':
      return t('stats.describe.dots', { by: period ?? var1, var2 });
    case 'DiscreteBar':
      return config.chart.subtype.endsWith('Stacked')
        ? t('stats.describe.stacked', { group, var2 }) + several
        : t('stats.describe.grouped', { group, var2 }) + several;
    case 'HistogramStacked':
      return t('stats.describe.stacked', { group, var2 }) + several;
    case 'Pie':
      return t('stats.describe.pie', { by: period ?? var1 }) + several;
    case 'HistogramCount':
      return period ? t('stats.describe.countPeriod', { period }) : t('stats.describe.countSteps', { var1 });
    default:
      return (
        t('stats.describe.count', {
          by: period ?? (config.var1 === 'People' ? t('stats.describe.person') : var1),
        }) + several
      );
  }
}

function operationPhrase(operation: StatsOperationName): string {
  switch (operation) {
    case 'Median':
      return t('stats.phrase.median');
    case 'Mean':
      return t('stats.phrase.mean');
    case 'TimeWeightedMean':
      return t('stats.phrase.timeWeightedMean');
    case 'Sum':
      return t('stats.phrase.sum');
    case 'Min':
      return t('stats.phrase.min');
    case 'Max':
      return t('stats.phrase.max');
    default:
      return t('stats.phrase.value');
  }
}

export function chartEmptyText(config: StatsChartConfig, dives: number): string {
  if (dives === 0) {
    return t('stats.empty.noDives');
  }
  const missing = variableLabel(config.var2 ?? config.var1);
  return t('stats.empty.noValue', { count: dives, variable: missing });
}
