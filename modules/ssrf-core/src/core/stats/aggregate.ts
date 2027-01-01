// AI-generated (Claude)
// What the statistics make of the values of many dives: quartiles, means, pairs. Port of the
// member functions of StatsVariable in stats/statsvariables.cpp.

import type { StatsOperationName } from '../../types/stats-chart';
import type { Dive } from '../model';
import type { BinValue, StatsBinner } from './binners';

/** A number of a dive in the preferred unit, NaN if it does not have it. */
export type Measure = (dive: Dive) => number;

export type StatsValue = { v: number; d: Dive };

/** Without dives, every number is NaN. */
export type Quartiles = {
  dives: Dive[];
  min: number;
  q1: number;
  q2: number;
  q3: number;
  max: number;
};

export type Operation = Exclude<StatsOperationName, 'Invalid'>;

/** Only with dives do the numbers mean anything. */
export type OperationResults = { dives: Dive[] } & Record<Operation, number>;

export type ScatterItem = { x: number; y: number; d: Dive };

/** Sorted. Dives of the same value stay in their order. */
export function valuesOf(measure: Measure, dives: readonly Dive[]): StatsValue[] {
  const values: StatsValue[] = [];
  for (const d of dives) {
    const v = measure(d);
    if (!Number.isNaN(v)) values.push({ v, d });
  }
  return values.sort((a, b) => a.v - b.v);
}

/**
 * Of sorted values. Between two of them it is interpolated, which is not strictly correct, as
 * the quartiles of a discrete distribution are ranges.
 */
export function quartilesOf(values: readonly StatsValue[]): Quartiles {
  const s = values.length;
  const dives = values.map(({ d }) => d);
  if (s === 0) return { dives, min: NaN, q1: NaN, q2: NaN, q3: NaN, max: NaN };

  const at = (i: number) => values[i].v;
  const firstQuarter = (i: number) => (3.0 * at(i) + at(i + 1)) / 4.0;
  const half = (i: number) => (at(i) + at(i + 1)) / 2.0;
  const lastQuarter = (i: number) => (at(i) + 3.0 * at(i + 1)) / 4.0;
  const quarter = Math.floor(s / 4);
  const middle = Math.floor(s / 2);
  const q2 = s % 2 === 0 ? half(middle - 1) : at(middle);
  const box = { dives, min: at(0), q2, max: at(s - 1) };
  switch (s % 4) {
    case 0:
      return { ...box, q1: lastQuarter(quarter - 1), q3: firstQuarter(s - quarter - 1) };
    case 1:
      return { ...box, q1: at(quarter), q3: at(s - quarter - 1) };
    case 2:
      return { ...box, q1: firstQuarter(quarter), q3: lastQuarter(s - quarter - 2) };
    default:
      return { ...box, q1: half(quarter), q3: half(s - quarter - 2) };
  }
}

export function applyOperations(measure: Measure, dives: readonly Dive[]): OperationResults {
  const values = valuesOf(measure, dives);
  const { q2, min, max, dives: counted } = quartilesOf(values);
  let sum = 0;
  let weighted = 0;
  let time = 0;
  for (const { v, d } of values) {
    sum += v;
    weighted += v * d.duration;
    time += d.duration;
  }
  return {
    dives: counted,
    Median: q2,
    Mean: sum / values.length,
    TimeWeightedMean: weighted / time,
    Sum: sum,
    Min: min,
    Max: max,
  };
}

/** The dives that have both, by x and then by y. */
export function scatterOf(x: Measure, y: Measure, dives: readonly Dive[]): ScatterItem[] {
  const items = dives.map((d) => ({ x: x(d), y: y(d), d }));
  return items
    .filter((item) => !Number.isNaN(item.x) && !Number.isNaN(item.y))
    .sort((a, b) => a.x - b.x || a.y - b.y);
}

/**
 * Something made of the dives of each bin. Bins in which no dive has the value are left out,
 * but for those between two others when `fillEmpty` asks for them.
 */
export function binned<T>(
  binner: StatsBinner,
  dives: readonly Dive[],
  fillEmpty: boolean,
  make: (dives: Dive[]) => T,
  isEmpty: (made: T) => boolean,
): BinValue<T>[] {
  const result: BinValue<T>[] = [];
  let used = 0;
  for (const { bin, value } of binner.binDives(dives, fillEmpty)) {
    const made = make(value);
    const empty = isEmpty(made);
    if (empty && (result.length === 0 || !fillEmpty)) continue;
    result.push({ bin, value: made });
    if (!empty) used = result.length;
  }
  return result.slice(0, used);
}
