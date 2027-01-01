// AI-generated (Claude)
// How the statistics sort dives into bins: the binner templates of stats/statsvariables.cpp.
//
// C++ has a class of bins per type of value. Here a bin is the value itself. A binner with a
// scale numbers its bins in whole numbers, a month being 2024 * 12 + 2, so that the bin after
// one is always that plus one.

import type { Dive, DiveSite, DiveTrip } from '../model';
import { compareStrings } from '../numeric';

export type Bin = number | string | DiveSite | DiveTrip;

/** A bin and what goes with it: its dives, or something made of them. */
export type BinValue<T, B extends Bin = Bin> = { bin: B; value: T };

/** Where the bins of a variable with a scale lie on an axis. */
export type BinScale = {
  lowerBound(bin: number): number;
  upperBound(bin: number): number;
  /** What the axis says at the lower bound, and at the upper one. */
  formatLowerBound(bin: number): string;
  formatUpperBound(bin: number): string;
  /** Whether the tick of the bin is worth keeping when there is no room for all. */
  preferBin(bin: number): boolean;
};

export type StatsBinner<B extends Bin = Bin> = {
  /** To choose it by, where a variable has more than one. */
  readonly name: string;
  readonly unitSymbol: string;
  compare(a: B, b: B): number;
  /** The bins that have dives, in order. `fillEmpty` adds the empty ones of a scale between. */
  binDives(dives: readonly Dive[], fillEmpty: boolean): BinValue<Dive[], B>[];
  format(bin: B): string;
  formatWithUnit(bin: B): string;
  /** Of the binners of a variable that is not discrete. */
  readonly scale?: BinScale;
};

type BinnerDefinition<B extends Bin> = {
  name?: string;
  unitSymbol?: string;
  compare(a: B, b: B): number;
  /** The bins of a dive. It counts in a bin as often as that is named. */
  binsOf(dive: Dive): readonly B[];
  format(bin: B): string;
  formatWithUnit?(bin: B): string;
  scale?: BinScale;
};

/** Any binner, of values that are the same bin if they are ===. */
export function makeBinner<B extends Bin>(definition: BinnerDefinition<B>): StatsBinner<B> {
  const { name = '', unitSymbol = '', compare, binsOf, format, scale } = definition;
  return {
    name,
    unitSymbol,
    compare,
    format,
    formatWithUnit:
      definition.formatWithUnit ??
      ((bin) => (unitSymbol ? `${format(bin)} ${unitSymbol}` : format(bin))),
    scale,
    binDives(dives, fillEmpty) {
      const byBin = new Map<B, Dive[]>();
      for (const dive of dives) {
        for (const bin of binsOf(dive)) {
          const others = byBin.get(bin);
          if (others) others.push(dive);
          else byBin.set(bin, [dive]);
        }
      }
      const bins = [...byBin.keys()].sort(compare);
      const result: BinValue<Dive[], B>[] = [];
      let previous: B | undefined;
      for (const bin of bins) {
        if (fillEmpty && typeof bin === 'number' && typeof previous === 'number') {
          for (let empty = previous + 1; empty < bin; empty += 1) {
            result.push({ bin: empty as B, value: [] });
          }
        }
        result.push({ bin, value: byBin.get(bin)! });
        previous = bin;
      }
      return result;
    },
  };
}

const byNumber = (a: number, b: number): number => a - b;

/** Bins that are whole numbers in an order, and nothing between them: a weekday, a rating. */
export function numberBinner(
  binOf: (dive: Dive) => number,
  format: (bin: number) => string,
): StatsBinner<number> {
  return makeBinner({ compare: byNumber, binsOf: (dive) => [binOf(dive)], format });
}

/** Bins that are names, of which a dive can have several. An empty one is none. */
export function textBinner(textsOf: (dive: Dive) => readonly string[]): StatsBinner<string> {
  return makeBinner({
    compare: compareStrings,
    binsOf: (dive) => textsOf(dive).filter((text) => text !== ''),
    format: (text) => text,
  });
}

type ScaleDefinition = {
  name: string;
  unitSymbol?: string;
  /** Undefined if the dive does not have the value. */
  binOf(dive: Dive): number | undefined;
  format(bin: number): string;
  formatWithUnit?(bin: number): string;
  lowerBound(bin: number): number;
  /** Otherwise the lower bound of the next bin. */
  upperBound?(bin: number): number;
  /** Otherwise as the bin. */
  formatLowerBound?(bin: number): string;
  /** Otherwise as the lower bound of the next bin. */
  formatUpperBound?(bin: number): string;
  preferBin?(bin: number): boolean;
};

/** Bins that follow on each other. */
export function scaleBinner(definition: ScaleDefinition): StatsBinner<number> {
  const { binOf, lowerBound, format, formatLowerBound = format } = definition;
  return makeBinner({
    name: definition.name,
    unitSymbol: definition.unitSymbol,
    compare: byNumber,
    binsOf: (dive) => {
      const bin = binOf(dive);
      return bin === undefined ? [] : [bin];
    },
    format,
    formatWithUnit: definition.formatWithUnit,
    scale: {
      lowerBound,
      upperBound: definition.upperBound ?? ((bin) => lowerBound(bin + 1)),
      formatLowerBound,
      formatUpperBound: definition.formatUpperBound ?? ((bin) => formatLowerBound(bin + 1)),
      preferBin: definition.preferBin ?? (() => true),
    },
  });
}

type RangeDefinition = Pick<ScaleDefinition, 'name' | 'unitSymbol' | 'binOf'> & {
  size: number;
  /** What the bounds are divided by, for bins of a fraction. */
  divisor?: number;
  decimals?: number;
  /** Where the first bin starts. */
  first?: number;
};

/** Ranges of a fixed size: 10–20, 20–30. */
export function rangeBinner(definition: RangeDefinition): StatsBinner<number> {
  const { size, divisor = 1, decimals = 0, first = 0 } = definition;
  const lowerBound = (bin: number) => (bin * size + first) / divisor;
  const formatLowerBound = (bin: number) => lowerBound(bin).toFixed(decimals);
  return scaleBinner({
    ...definition,
    lowerBound,
    formatLowerBound,
    format: (bin) => `${formatLowerBound(bin)}–${(((bin + 1) * size) / divisor).toFixed(decimals)}`,
  });
}
