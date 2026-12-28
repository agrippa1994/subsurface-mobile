// AI-generated (Claude)
// A quantity set with a stepper, which moves in round steps of whichever unit is shown.

import { fromUnit, inUnit, unitLabel, type Quantity, type Units } from './units';
import { decimals } from '@/i18n';

export type StepRange = { min: number; max: number; step: number };

export type UnitStepper = {
  range(units: Units): StepRange;
  /** The core's figure as the stepper shows it. */
  value(raw: number, units: Units): number;
  /** The inverse, kept inside the range. */
  raw(value: number, units: Units): number;
  /** A value with its unit. */
  format(value: number, units: Units): string;
};

/** On a multiple of the step, without the dust that adding up 0.05 collects. */
export function toStep(value: number, step: number): number {
  return Number((Math.round(value / step) * step).toFixed(6));
}

/**
 * `ranges` has one per unit, in that unit. By default the value is snapped to the step, so
 * that after a unit switch 18 m reads 60 ft rather than 59 and stepping stays on round
 * values; `exact` shows it as it is, rounded to a whole one.
 */
export function unitStepper<Q extends Quantity>(
  quantity: Q,
  ranges: Record<Units[Q], StepRange>,
  { exact = false, per = '' }: { exact?: boolean; per?: string } = {},
): UnitStepper {
  const range = (units: Units) => ranges[units[quantity] as Units[Q]];
  return {
    range,
    value: (raw, units) =>
      toStep(inUnit(quantity, raw, units), exact ? 1 : range(units).step),
    raw: (value, units) => {
      const { min, max } = range(units);
      return fromUnit(quantity, Math.min(max, Math.max(min, value)), units);
    },
    format: (value, units) => {
      const { step } = range(units);
      const text = decimals(Number.isInteger(step) ? value : value.toFixed(2));
      return `${text} ${unitLabel(quantity, units)}${per}`;
    },
  };
}
