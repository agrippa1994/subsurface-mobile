// AI-generated (Claude)
// What the statistics can be about: port of stats/statsvariables.cpp, whose order and names
// these are. A saved chart holds the names.
//
// - A discrete variable has values without a distance, such as a buddy. A dive may have several.
// - A continuous one has a scale: the date.
// - A numeric one can also be averaged.

import type { StatsVariableKind } from '../../types/stats-chart';
import { totalWeight } from '../dive';
import {
  DiveMode,
  gasmixIsAir,
  gasmixIsInvalid,
  gasmixIsOxygen,
  gasmixToType,
  gastypeName,
  getHe,
  getO2,
  type GasMix,
} from '../gas';
import { state, type Dive, type DiveSite, type DiveTrip } from '../model';
import { compareStrings, idiv, lrint, toInt } from '../numeric';
import { LengthUnit, prefs, TemperatureUnit, VolumeUnit, WeightUnit } from '../prefs';
import { utcMonth, utcWeekday, utcYear } from '../time';
import { gramsToLbs, mkelvinToC, mkelvinToF, mlToCuft, mmToFeet } from '../units';
import { foldText } from '../api/text-fold';
import type { Measure, Operation } from './aggregate';
import {
  makeBinner,
  numberBinner,
  rangeBinner,
  scaleBinner,
  textBinner,
  type StatsBinner,
} from './binners';
import { ndlDecoBinner, ndlDecoMinutes } from './ndl-deco';
import {
  formatDayOfWeek,
  formatTripTitle,
  getDepthUnit,
  getTempUnit,
  getVolumeUnit,
  getWeightUnit,
  monthName,
} from './stats-helpers';

export type StatsVariable = {
  readonly name: string;
  readonly type: StatsVariableKind;
  /** In the preferred units, as everything here that is a function. */
  unitSymbol(): string;
  /** How many of them an axis shows. */
  decimals(): number;
  /** Never empty. */
  binners(): readonly StatsBinner[];
  /** Only a numeric variable has any. */
  readonly operations: readonly Operation[];
  /** NaN if the dive does not have it, or if the variable is discrete. */
  measure: Measure;
};

const isMetric = {
  depth: () => prefs.units.length === LengthUnit.METERS,
  volume: () => prefs.units.volume === VolumeUnit.LITER,
  temperature: () => prefs.units.temperature === TemperatureUnit.CELSIUS,
  weight: () => prefs.units.weight === WeightUnit.KG,
};

function discrete(name: string, ...binners: StatsBinner[]): StatsVariable {
  return {
    name,
    type: 'discrete',
    unitSymbol: () => '',
    decimals: () => 0,
    binners: () => binners,
    operations: [],
    measure: () => NaN,
  };
}

// What makes sense of a variable: a sum of depths, and a mean over time for what lasts.
const SUMMABLE: readonly Operation[] = ['Median', 'Mean', 'Sum', 'Min', 'Max'];
const LASTING: readonly Operation[] = ['Median', 'Mean', 'TimeWeightedMean', 'Min', 'Max'];

// --- The date. Weeks are left out, being counted differently around the world. ------------

/** Days from 1970 to the day before the first of the month, which is where a bin starts. */
const startOfMonth = (year: number, month: number): number =>
  new Date(0).setUTCFullYear(year, month, 0) / 86400000;

/** Bins of `perYear` to the year. On an axis the first of a year says the year instead. */
function partOfYearBinner(
  name: string,
  perYear: number,
  nameOf: (part: number) => string,
  format: (year: number, part: string) => string,
): StatsBinner<number> {
  const yearOf = (bin: number) => Math.floor(bin / perYear);
  const partOf = (bin: number) => bin % perYear;
  const months = 12 / perYear;
  return scaleBinner({
    name,
    binOf: ({ when }) => utcYear(when) * perYear + Math.floor(utcMonth(when) / months),
    format: (bin) => format(yearOf(bin), nameOf(partOf(bin))),
    lowerBound: (bin) => startOfMonth(yearOf(bin), partOf(bin) * months),
    formatLowerBound: (bin) => (partOf(bin) === 0 ? String(yearOf(bin)) : nameOf(partOf(bin))),
    preferBin: (bin) => partOf(bin) === 0,
  });
}

const dateBinners = [
  partOfYearBinner('Yearly', 1, String, (year) => String(year)),
  partOfYearBinner(
    'Quarterly',
    4,
    (part) => `Q${part + 1}`,
    (year, part) => `${year} ${part}`,
  ),
  partOfYearBinner('Monthly', 12, monthName, (year, part) => `${part} ${year}`),
];

const date: StatsVariable = {
  ...discrete('Date', ...dateBinners),
  type: 'continuous',
  measure: (d) => d.when / 86400.0,
};

// --- What is measured ------------------------------------------------------------------

/** "in 5 m steps", whose bins divide what `valueOf` says and cut the rest off. */
function stepBinner(
  size: number,
  unitSymbol: string,
  valueOf: (dive: Dive) => number | undefined,
): StatsBinner<number> {
  return rangeBinner({
    name: `in ${size} ${unitSymbol} steps`,
    unitSymbol,
    size,
    binOf: (dive) => {
      const value = valueOf(dive);
      return value === undefined ? undefined : idiv(value, size);
    },
  });
}

function depth(
  name: string,
  operations: readonly Operation[],
  depthOf: (dive: Dive) => number,
): StatsVariable {
  const meters = [5, 10, 20].map((size) =>
    stepBinner(size, getDepthUnit(true), (d) => idiv(depthOf(d), 1000)),
  );
  const feet = [15, 30, 60].map((size) =>
    stepBinner(size, getDepthUnit(false), (d) => lrint(mmToFeet(depthOf(d)))),
  );
  return {
    name,
    type: 'numeric',
    unitSymbol: () => getDepthUnit(),
    decimals: () => 1,
    binners: () => (isMetric.depth() ? meters : feet),
    operations,
    measure: (d) => (isMetric.depth() ? depthOf(d) / 1000.0 : mmToFeet(depthOf(d))),
  };
}

const durationBinners = [
  ...[5, 10, 30].map((size) => stepBinner(size, 'min', (d) => idiv(d.duration, 60))),
  scaleBinner({
    name: 'in hours',
    unitSymbol: 'h',
    binOf: (d) => idiv(d.duration, 3600),
    format: String,
    lowerBound: (hour) => hour,
  }),
];

const duration: StatsVariable = {
  name: 'Duration',
  type: 'numeric',
  unitSymbol: () => 'min',
  decimals: () => 0,
  binners: () => durationBinners,
  operations: SUMMABLE,
  measure: (d) => d.duration / 60.0,
};

const literBinners = [2, 5, 10].map((size) =>
  stepBinner(size, `${getVolumeUnit(true)}/min`, (d) =>
    d.sac > 0 ? idiv(d.sac, 1000) : undefined,
  ),
);
// Cubic feet need steps of a fraction. They are counted in hundredths, to stay whole.
const cuftBinners = [10, 20, 40, 80].map((size) => {
  const unitSymbol = `${getVolumeUnit(false)}/min`;
  return rangeBinner({
    name: `in ${(size / 100).toFixed(2)} ${unitSymbol} steps`,
    unitSymbol,
    size,
    divisor: 100,
    decimals: 2,
    binOf: (d) => (d.sac > 0 ? idiv(lrint(mlToCuft(d.sac) * 100.0), size) : undefined),
  });
});

const sac: StatsVariable = {
  name: 'SAC',
  type: 'numeric',
  unitSymbol: () => `${getVolumeUnit()}/min`,
  decimals: () => (isMetric.volume() ? 0 : 2),
  binners: () => (isMetric.volume() ? literBinners : cuftBinners),
  operations: LASTING,
  measure: (d) => {
    if (d.sac <= 0) return NaN;
    return isMetric.volume() ? d.sac / 1000.0 : mlToCuft(d.sac);
  },
};

function temperature(name: string, mkelvinOf: (dive: Dive) => number): StatsVariable {
  const inSteps = (metric: boolean, degrees: (mkelvin: number) => number) =>
    [2, 5, 10, 20].map((size) =>
      stepBinner(size, getTempUnit(metric), (d) => {
        const mkelvin = mkelvinOf(d);
        return mkelvin > 0 ? toInt(degrees(mkelvin)) : undefined;
      }),
    );
  const celsius = inSteps(true, mkelvinToC);
  const fahrenheit = inSteps(false, mkelvinToF);
  return {
    name,
    type: 'numeric',
    unitSymbol: () => getTempUnit(),
    decimals: () => 1,
    binners: () => (isMetric.temperature() ? celsius : fahrenheit),
    operations: LASTING,
    measure: (d) => {
      const mkelvin = mkelvinOf(d);
      if (mkelvin <= 0) return NaN;
      return isMetric.temperature() ? mkelvinToC(mkelvin) : mkelvinToF(mkelvin);
    },
  };
}

const kgBinners = [1, 2, 5, 10].map((size) =>
  stepBinner(size, getWeightUnit(true), (d) => idiv(totalWeight(d), 1000)),
);
const lbsBinners = [2, 4, 10, 20].map((size) =>
  stepBinner(size, getWeightUnit(false), (d) => lrint(gramsToLbs(totalWeight(d)))),
);

const weight: StatsVariable = {
  name: 'Weight',
  type: 'numeric',
  unitSymbol: () => getWeightUnit(),
  decimals: () => 1,
  binners: () => (isMetric.weight() ? kgBinners : lbsBinners),
  operations: SUMMABLE,
  measure: (d) => (isMetric.weight() ? totalWeight(d) / 1000.0 : gramsToLbs(totalWeight(d))),
};

// Numbers start at 1. A dive of number 0 has none, and is in no bin.
const diveNumberBinners = [5, 10, 20, 50, 100, 200].map((size) =>
  rangeBinner({
    name: `in ${size} steps`,
    size,
    first: 1,
    binOf: (d) => (d.number > 0 ? idiv(d.number - 1, size) : undefined),
  }),
);

const diveNumber: StatsVariable = {
  name: 'Dive #',
  type: 'numeric',
  unitSymbol: () => '',
  decimals: () => 0,
  binners: () =>
    state.log.dives.length > 1000 ? diveNumberBinners.slice(2) : diveNumberBinners.slice(0, 4),
  operations: ['Median', 'Mean'],
  measure: (d) => (d.number >= 0 ? d.number : NaN),
};

// --- Gas -----------------------------------------------------------------------------------

/** The gas with the most oxygen. */
function richest(d: Dive): GasMix | undefined {
  let best = d.cylinders[0]?.gasmix;
  for (const { gasmix } of d.cylinders) if (getO2(gasmix) > getO2(best)) best = gasmix;
  return best;
}

/** The gas for the bottom: with the most helium, and among those with the least oxygen. */
function deepest(d: Dive): GasMix | undefined {
  let best = d.cylinders[0]?.gasmix;
  for (const { gasmix } of d.cylinders) {
    const more = getHe(gasmix) - getHe(best) || getO2(best) - getO2(gasmix);
    if (more > 0) best = gasmix;
  }
  return best;
}

function gasContent(
  name: string,
  gasOf: (dive: Dive) => GasMix | undefined,
  permilleOf: (mix: GasMix) => number,
): StatsVariable {
  const binners = [2, 5, 10, 20].map((size) =>
    rangeBinner({
      name: `In ${size}% steps`,
      unitSymbol: '%',
      size,
      binOf: (d) => {
        const mix = gasOf(d);
        return mix && idiv(idiv(permilleOf(mix), 10), size);
      },
    }),
  );
  return {
    name,
    type: 'numeric',
    unitSymbol: () => '%',
    decimals: () => 1,
    binners: () => binners,
    operations: LASTING,
    measure: (d) => {
      const mix = gasOf(d);
      return mix ? permilleOf(mix) / 10.0 : NaN;
    },
  };
}

/** The mixes of a dive's cylinders, those that are any. */
const mixesOf = (d: Dive): GasMix[] =>
  d.cylinders.map((cylinder) => cylinder.gasmix).filter((mix) => !gasmixIsInvalid(mix));

// Here a dive counts once for each of its cylinders, as on the desktop, and in the steps below
// once for each bin.
const generalGasBinner: StatsBinner<number> = makeBinner({
  name: 'General',
  compare: (a, b) => a - b,
  binsOf: (d) => mixesOf(d).map(gasmixToType),
  format: gastypeName,
});

// The order of the bins: air, oxygen, nitrox by its oxygen, trimix by its oxygen and then its
// helium. In one number they are kind, oxygen and helium, the latter two in percent.
enum GasKind {
  Air,
  Oxygen,
  Nitrox,
  Trimix,
}
const gasBin = (kind: GasKind, o2 = 0, he = 0): number => (kind * 1000 + o2) * 1000 + he;

function gasStepBinner(size: number): StatsBinner<number> {
  const percent = (permille: number) => idiv(idiv(permille, 10), size) * size;
  const binOf = (mix: GasMix) => {
    if (gasmixIsAir(mix)) return gasBin(GasKind.Air);
    if (gasmixIsOxygen(mix)) return gasBin(GasKind.Oxygen);
    const o2 = percent(getO2(mix));
    return getHe(mix) === 0
      ? gasBin(GasKind.Nitrox, o2)
      : gasBin(GasKind.Trimix, o2, percent(getHe(mix)));
  };
  return makeBinner({
    name: `in ${size}% steps`,
    compare: (a, b) => a - b,
    binsOf: (d) => [...new Set(mixesOf(d).map(binOf))],
    format: (bin) => {
      const he = bin % 1000;
      const o2 = idiv(bin, 1000) % 1000;
      switch (idiv(bin, 1000000) as GasKind) {
        case GasKind.Air:
          return 'Air';
        case GasKind.Oxygen:
          return 'Oxygen';
        case GasKind.Nitrox:
          return `EAN${o2}–${o2 + size - 1}`;
        case GasKind.Trimix:
          return `${o2}/${he}–${o2 + size - 1}/${he + size - 1}`;
      }
    },
  });
}

// --- Text and things -----------------------------------------------------------------------

/** What QString::trimmed() takes off. trim() would take more, such as a no-break space. */
const trimmed = (text: string): string => text.replace(/^[ \t\n\r\f\v]+|[ \t\n\r\f\v]+$/g, '');
const listed = (text: string): string[] => text.split(',').map(trimmed);
const unique = (texts: string[]): string[] => [...new Set(texts.map(trimmed))];

const DIVE_MODE_NAMES = ['Open circuit', 'CCR', 'pSCR', 'Freedive'];
const diveModeBinner = numberBinner(
  ({ dcs: [{ divemode }] }) =>
    divemode >= 0 && divemode < DiveMode.NUM_DIVEMODE ? divemode : DiveMode.OC,
  (mode) => DIVE_MODE_NAMES[mode],
);

const starBinner = (starsOf: (dive: Dive) => number): StatsBinner<number> =>
  numberBinner(starsOf, (stars) => '\u{1F31F}'.repeat(Math.max(stars, 0)));

const byName = (a: string, b: string): number => compareStrings(foldText(a), foldText(b));

const siteBinner: StatsBinner<DiveSite> = makeBinner({
  compare: (a, b) => byName(a.name, b.name) || a.uuid - b.uuid,
  binsOf: (d) => (d.diveSite ? [d.diveSite] : []),
  format: (site) => site.name,
});

const tripBinner: StatsBinner<DiveTrip> = makeBinner({
  compare: (a, b) =>
    (a.dives[0]?.when ?? 0) - (b.dives[0]?.when ?? 0) ||
    byName(formatTripTitle(a), formatTripTitle(b)) ||
    a.id - b.id,
  binsOf: (d) => (d.divetrip ? [d.divetrip] : []),
  format: formatTripTitle,
});

export const statsVariables: readonly StatsVariable[] = [
  date,
  depth('Max. Depth', SUMMABLE, (d) => d.maxdepth),
  depth('Mean Depth', LASTING, (d) => d.meandepth),
  duration,
  sac,
  temperature('Water temperature', (d) => d.watertemp),
  temperature('Air temperature', (d) => d.airtemp),
  weight,
  diveNumber,
  gasContent('O₂ (max)', richest, getO2),
  gasContent('O₂ (bottom gas)', deepest, getO2),
  gasContent('He (max)', deepest, getHe),
  discrete('Dive mode', diveModeBinner),
  discrete(
    'People',
    textBinner((d) => [...listed(d.buddy), ...listed(d.diveguide)]),
  ),
  discrete(
    'Buddies',
    textBinner((d) => listed(d.buddy)),
  ),
  discrete(
    'Dive guides',
    textBinner((d) => listed(d.diveguide)),
  ),
  discrete(
    'Tags',
    textBinner((d) => d.tags.map(trimmed)),
  ),
  discrete('Gas type', generalGasBinner, ...[2, 5, 10, 20].map(gasStepBinner)),
  discrete(
    'Suit type',
    textBinner((d) => [d.suit]),
  ),
  discrete(
    'Weightsystem',
    textBinner((d) => unique(d.weightsystems.map((ws) => ws.description))),
  ),
  discrete(
    'Cylinder type',
    textBinner((d) => unique(d.cylinders.map((cylinder) => cylinder.description))),
  ),
  discrete('Dive site', siteBinner),
  discrete('Dive trip', tripBinner),
  discrete(
    'Day of week',
    numberBinner((d) => utcWeekday(d.when), formatDayOfWeek),
  ),
  discrete(
    'Month of year',
    numberBinner((d) => utcMonth(d.when), monthName),
  ),
  discrete(
    'Rating',
    starBinner((d) => d.rating),
  ),
  discrete(
    'Visibility',
    starBinner((d) => d.visibility),
  ),
  discrete(
    'Dive computer',
    textBinner((d) => unique(d.dcs.map((dc) => dc.model))),
  ),
  {
    name: 'NDL / Deco time',
    type: 'numeric',
    unitSymbol: () => 'min',
    decimals: () => 1,
    binners: () => [ndlDecoBinner],
    operations: ['Median', 'Mean', 'Min', 'Max'],
    measure: ndlDecoMinutes,
  },
];
