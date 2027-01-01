// AI-generated (Claude)
// The configuration of a statistics chart: what the app persists as JSON, and the StatsState
// it stands for. Port of bindings/stats-config.cpp.

import type {
  StatsChartConfig,
  StatsChartOptions,
  StatsFeature,
  StatsVariableOption,
} from '../../types/stats-chart';
import { fail } from '../errors';
import {
  CHART_SUBTYPES,
  CHART_TYPES,
  OPERATIONS,
  SORT_MODES,
  StatsState,
} from '../stats/statsstate';
import { statsVariables, type StatsVariable } from '../stats/statsvariables';
import { getBool } from './args';

type Json = Record<string, unknown>;

export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `value` if it is one of `names`. What a newer or older app has saved may not be. */
const oneOf = <T extends string>(names: readonly T[], value: unknown): T | undefined =>
  names.find((name) => name === value);

const variableNamed = (name: unknown): StatsVariable | undefined =>
  statsVariables.find((variable) => variable.name === name);

const isIndex = (value: unknown): value is number => Number.isInteger(value);

function setChart(state: StatsState, chart: Json): void {
  const type = oneOf(CHART_TYPES, chart.type);
  const subtype = oneOf(CHART_SUBTYPES, chart.subtype);
  if (type && subtype) state.setChart(type, subtype);
}

function setOperation(state: StatsState, name: unknown): void {
  const operation = oneOf(OPERATIONS, name);
  if (operation) state.setOperation(operation);
}

function setSort(state: StatsState, name: unknown): void {
  const mode = oneOf(SORT_MODES, name);
  if (mode) state.setSortMode(mode);
}

const setVar2 = (state: StatsState, name: unknown): void =>
  state.setVar2(variableNamed(name) ?? null);

/**
 * The state a persisted configuration describes, in the order in which the choices constrain
 * each other: a binner means something only for its variable, and a chart only once all else is
 * decided, so that a saved chart that is not recommended stays as the user chose it.
 */
export function statsStateFrom(config: unknown): StatsState {
  const state = new StatsState();
  if (!isObject(config)) return state;

  const var1 = variableNamed(config.var1);
  if (var1) state.setVar1(var1);
  setVar2(state, config.var2);
  if (isIndex(config.binner1) && state.binners1().names.length) state.setBinner1(config.binner1);
  if (isIndex(config.binner2) && state.binners2().names.length) state.setBinner2(config.binner2);
  setOperation(state, config.operation);
  if (isObject(config.chart)) setChart(state, config.chart);
  setSort(state, config.sort);

  if (isObject(config.features)) {
    for (const key of Object.keys(state.features) as StatsFeature[]) {
      state.features[key] = getBool(config.features, key, state.features[key]);
    }
  }
  return state;
}

/** One choice of the user's on top of it. */
export function applyStatsChange(state: StatsState, { kind, value }: Json): void {
  const isText = typeof value === 'string';
  if (kind === 'var1') {
    const variable = variableNamed(value);
    if (variable) state.setVar1(variable);
  } else if (kind === 'var2') {
    setVar2(state, value);
  } else if (kind === 'binner1' && isIndex(value)) {
    state.setBinner1(value);
  } else if (kind === 'binner2' && isIndex(value)) {
    state.setBinner2(value);
  } else if (kind === 'operation' && isText) {
    setOperation(state, value);
  } else if (kind === 'chart' && isObject(value)) {
    setChart(state, value);
  } else if (kind === 'sort' && isText) {
    setSort(state, value);
  } else if (kind === 'feature' && isObject(value)) {
    const feature = oneOf(Object.keys(state.features) as StatsFeature[], value.key);
    if (feature) state.features[feature] = getBool(value, 'on', false);
  } else {
    fail(`unknown statistics change: ${typeof kind === 'string' ? kind : ''}`);
  }
}

/** What the state settled on, to persist. */
export function statsConfigJson(state: StatsState): StatsChartConfig {
  return {
    var1: state.var1.name,
    var2: state.var2?.name ?? null,
    binner1: state.binners1().selected,
    binner2: state.binners2().selected,
    operation: state.var2Operation,
    chart: { type: state.type, subtype: state.subtype },
    sort: state.sortMode,
    features: { ...state.features },
  };
}

const variableOption = (variable: StatsVariable): StatsVariableOption => ({
  name: variable.name,
  type: variable.type,
  unit: variable.unitSymbol(),
});

/** What can be chosen next. */
export function statsOptionsJson(state: StatsState): StatsChartOptions {
  return {
    var1: statsVariables.map(variableOption),
    var2: statsVariables.filter((variable) => variable !== state.var1).map(variableOption),
    binners1: state.binners1().names,
    binners2: state.binners2().names,
    operations: state.operations(),
    sorts: state.sortModes(),
    charts: state.charts(),
    features: state.chartFeatures(),
  };
}
