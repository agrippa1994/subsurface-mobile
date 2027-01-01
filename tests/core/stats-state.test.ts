// AI-generated (Claude)
// stats/statsstate.cpp: which choices allow which others. Upstream has no test of it, so the
// expectations are read off the C++ code. And the configuration, which is how the app keeps a
// state (bindings/stats-config.cpp).

import { describe, expect, it } from 'vitest';

import {
  applyStatsChange,
  statsConfigJson,
  statsOptionsJson,
  statsStateFrom,
} from '../../modules/ssrf-core/src/core/api/stats-config';
import { StatsState } from '../../modules/ssrf-core/src/core/stats/statsstate';
import { statsVariables } from '../../modules/ssrf-core/src/core/stats/statsvariables';

const variable = (name: string) => statsVariables.find((v) => v.name === name)!;

/** A state as the user gets to it. */
function stateOf(var1: string, var2?: string, binner1?: number, binner2?: number): StatsState {
  const state = new StatsState();
  state.setVar1(variable(var1));
  state.setVar2(var2 === undefined ? null : variable(var2));
  if (binner1 !== undefined) state.setBinner1(binner1);
  if (binner2 !== undefined) state.setBinner2(binner2);
  return state;
}

const offered = (state: StatsState) => [...new Set(state.charts().map((chart) => chart.type))];
const warned = (state: StatsState) => [
  ...new Set(
    state
      .charts()
      .filter((chart) => chart.warning)
      .map((chart) => chart.type),
  ),
];

describe('a new state', () => {
  it('counts the dives of each year', () => {
    const state = new StatsState();
    expect(state.var1.name).toBe('Date');
    expect(state.var2).toBeNull();
    expect(state.var1Binner!.name).toBe('Yearly');
    expect([state.type, state.subtype]).toEqual(['HistogramCount', 'Vertical']);
    expect(state.sortMode).toBe('Bin');
  });
});

describe('the charts of two variables', () => {
  it('has a histogram or categories for one variable with a scale', () => {
    const state = stateOf('Max. Depth');
    expect(offered(state)).toEqual(['HistogramCount', 'DiscreteCount', 'Pie']);
    expect(warned(state)).toEqual(['DiscreteCount', 'Pie']);
    expect(state.type).toBe('HistogramCount');
  });

  it('has only categories for a discrete one', () => {
    const state = stateOf('Dive site');
    expect(offered(state)).toEqual(['DiscreteCount', 'Pie']);
    expect(warned(state)).toEqual([]);
  });

  it('has a scatter graph for two numbers without bins', () => {
    const state = stateOf('Max. Depth', 'SAC', 0);
    expect(offered(state)).toEqual(['ScatterPlot']);
    expect(state.type).toBe('ScatterPlot');
    expect(state.operations()).toEqual([]);
    expect(state.binners2()).toEqual({ names: [], selected: -1 });
  });

  it('has boxes and dots for a number in bins, and bars once it has an operation', () => {
    const state = stateOf('Dive site', 'SAC');
    expect(offered(state)).toEqual(['DiscreteScatter', 'DiscreteBox']);
    state.setOperation('Mean');
    expect(offered(state)).toEqual(['DiscreteValue']);
    expect([state.type, state.subtype]).toEqual(['DiscreteValue', 'Vertical']);
  });

  it('has bars for categories in categories, and stacks in a histogram', () => {
    expect(offered(stateOf('Dive site', 'Dive mode'))).toEqual(['DiscreteBar']);
    const state = stateOf('Date', 'Dive mode');
    expect(offered(state)).toEqual(['HistogramStacked', 'DiscreteBar']);
    expect(warned(state)).toEqual(['DiscreteBar']);
  });

  it('does not warn if there is nothing better', () => {
    const state = stateOf('Dive site', 'Date');
    expect(offered(state)).toEqual(['DiscreteBar']);
    expect(warned(state)).toEqual([]);
  });

  it('marks the one chosen', () => {
    const state = stateOf('Dive site');
    state.setChart('DiscreteCount', 'Horizontal');
    expect(state.charts().filter((chart) => chart.selected)).toEqual([
      {
        type: 'DiscreteCount',
        subtype: 'Horizontal',
        name: 'Categorical',
        subtypeName: 'horizontal',
        warning: false,
        selected: true,
      },
    ]);
  });
});

describe('a choice', () => {
  it('keeps a chart that is not recommended until a variable changes', () => {
    const state = stateOf('Max. Depth');
    state.setChart('Pie', 'Pie');
    state.setBinner1(2);
    expect(state.type).toBe('Pie');
    state.setVar1(variable('Mean Depth'));
    expect(state.type).toBe('HistogramCount');
  });

  it('takes a chart there is for one there is not', () => {
    const state = stateOf('Dive site');
    state.setChart('ScatterPlot', 'Dots');
    expect([state.type, state.subtype]).toEqual(['DiscreteCount', 'Vertical']);
  });

  it('does not set a variable against itself', () => {
    const state = stateOf('SAC', 'Max. Depth');
    state.setVar1(variable('Max. Depth'));
    expect(state.var2).toBeNull();
  });

  it('finds a number for a first variable that loses its bins', () => {
    const state = stateOf('Max. Depth', 'Dive mode');
    state.setBinner1(0);
    expect(state.var1Binner).toBeNull();
    expect(state.var2!.name).toBe('Mean Depth');
    // Without a number to set it against, it gets its bins back.
    state.setVar2(null);
    expect(state.var1Binner!.name).toBe('in 5 m steps');
  });

  it('has either a binner or an operation for the second variable', () => {
    const state = stateOf('Dive site', 'SAC');
    state.setOperation('Max');
    state.setBinner2(1);
    expect(state.var2Operation).toBe('Invalid');
    state.setOperation('Min');
    expect(state.var2Binner).toBeNull();
    // A sum of SACs makes no sense.
    state.setOperation('Sum');
    expect(state.var2Operation).toBe('Invalid');
  });

  it('drops the binner of another variable', () => {
    const state = stateOf('Max. Depth', undefined, 3);
    expect(state.var1Binner!.name).toBe('in 20 m steps');
    state.setVar1(variable('Dive site'));
    expect(state.binners1()).toEqual({ names: [], selected: -1 });
  });

  it('goes by the first bins for an index there is not', () => {
    const state = stateOf('Date', undefined, 99);
    expect(state.var2!.name).toBe('Max. Depth');
    const discrete = stateOf('Gas type', undefined, 99);
    expect(discrete.var1Binner!.name).toBe('General');
  });
});

describe('what there is to choose', () => {
  it('lists binners with none, where there can be none', () => {
    expect(stateOf('Date').binners1()).toEqual({
      names: ['none', 'Yearly', 'Quarterly', 'Monthly'],
      selected: 1,
    });
    // A second variable without bins has to be a number.
    expect(stateOf('Dive site', 'Date').binners2()).toEqual({
      names: ['Yearly', 'Quarterly', 'Monthly'],
      selected: 0,
    });
    expect(stateOf('Dive site', 'Duration').binners2()).toEqual({
      names: ['none', 'in 5 min steps', 'in 10 min steps', 'in 30 min steps', 'in hours'],
      selected: 0,
    });
  });

  it('lists the operations of the second variable', () => {
    expect(stateOf('Date', 'Duration').operations()).toEqual([
      { key: 'Invalid', name: 'none' },
      { key: 'Median', name: 'Median' },
      { key: 'Mean', name: 'Mean' },
      { key: 'Sum', name: 'Sum' },
      { key: 'Min', name: 'Minimum' },
      { key: 'Max', name: 'Maximum' },
    ]);
    expect(stateOf('Date', 'Dive mode').operations()).toEqual([]);
  });

  it('sorts a histogram only by its bins', () => {
    const keys = (state: StatsState) => state.sortModes().map((mode) => mode.key);
    expect(keys(stateOf('Date'))).toEqual([]);
    expect(keys(stateOf('Dive site'))).toEqual(['Bin', 'Count']);
    const values = stateOf('Dive site', 'SAC');
    expect(keys(values)).toEqual([]);
    values.setOperation('Mean');
    expect(keys(values)).toEqual(['Bin', 'Count', 'Value']);
  });

  it('marks mean and median of a number only', () => {
    const keys = (state: StatsState) => state.chartFeatures().map((feature) => feature.key);
    expect(keys(stateOf('Date'))).toEqual(['labels']);
    expect(keys(stateOf('SAC'))).toEqual(['labels', 'median', 'mean']);
    expect(keys(stateOf('SAC', 'Duration', 0))).toEqual(['regression', 'confidence']);
    expect(keys(stateOf('Dive site', 'Duration'))).toEqual(['quartiles']);
  });
});

describe('the configuration', () => {
  it('comes back as it went, for every chart of every pair', () => {
    const names = statsVariables.map((v) => v.name);
    for (const var1 of names) {
      for (const var2 of [null, ...names]) {
        const state = statsStateFrom({ var1, var2 });
        expect(state.var2?.name ?? null).toBe(var1 === var2 ? null : var2);
        expect(state.charts().filter((chart) => chart.selected)).toHaveLength(1);
        for (const { type, subtype } of state.charts()) {
          applyStatsChange(state, { kind: 'chart', value: { type, subtype } });
          const config = statsConfigJson(state);
          expect(config.chart).toEqual({ type, subtype });
          expect(statsConfigJson(statsStateFrom(config))).toEqual(config);
        }
      }
    }
  });

  it('makes do with what it does not know', () => {
    const fresh = statsConfigJson(new StatsState());
    for (const config of [undefined, null, [], 'x', {}, { var1: 'Nothing', chart: { type: 1 } }]) {
      expect(statsConfigJson(statsStateFrom(config))).toEqual(fresh);
    }
  });

  it('refuses a change it does not know', () => {
    const change = (kind: unknown, value: unknown) => () =>
      applyStatsChange(new StatsState(), { kind, value });
    expect(change('nonsense', 1)).toThrow('unknown statistics change: nonsense');
    expect(change('binner1', 'two')).toThrow('unknown statistics change: binner1');
    expect(change(undefined, 1)).toThrow('unknown statistics change: ');
    expect(change('var1', 'Nothing')).not.toThrow();
  });

  it('turns features on and off', () => {
    const state = new StatsState();
    applyStatsChange(state, { kind: 'feature', value: { key: 'labels', on: false } });
    expect(statsOptionsJson(state).features).toEqual([{ key: 'labels', on: false }]);
  });
});
