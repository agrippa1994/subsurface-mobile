// AI-generated (Claude)
// Figures as text: what a form field is seeded with, and what is read back out of it.
//
// Fields are kept as text rather than numbers on purpose: a numeric draft cannot represent
// "the digits have been deleted and new ones are about to be typed", and re-formatting a
// half-typed number under the cursor is the classic way to make a form unusable.

import { fromUnit, inUnit, UNIT_DIGITS, type Quantity, type Units } from './units';
import { decimals } from '@/i18n';

/**
 * What a field is seeded with, so that editing round-trips: the figure in the diver's unit
 * and as fine as the app shows it elsewhere. Empty for 0, which is the core's "not set".
 */
export function unitInputText(quantity: Quantity, raw: number, units: Units): string {
  if (raw <= 0) {
    return '';
  }
  return plainNumber(inUnit(quantity, raw, units), UNIT_DIGITS[units[quantity]]);
}

/** Trailing zeros are noise in a field the user is about to edit. */
export function plainNumber(value: number, digits: number): string {
  return decimals(Number(value.toFixed(digits)));
}

/**
 * A number as typed, accepting the comma decimal separator a German or French
 * keyboard produces. Returns null for anything that is not a number, and
 * `undefined` for an empty field - which is a different thing: "not set" is a
 * legitimate value for a pressure the diver never wrote down, whereas "12,5,3"
 * is a mistake the editor must refuse to save. Negative only where that can be.
 */
export function parseNumberInput(text: string, signed = false): number | null | undefined {
  const trimmed = text.trim().replace(',', '.').replace(/^−/, '-');
  if (trimmed === '') {
    return undefined;
  }
  const value = Number(trimmed);
  return Number.isFinite(value) && (signed || value >= 0) ? value : null;
}

/** A field in the core's unit: `undefined` for empty, null for unreadable. */
export function parseUnitInput(
  quantity: Quantity,
  text: string,
  units: Units,
): number | null | undefined {
  // Of all quantities only a temperature can be below zero.
  const value = parseNumberInput(text, quantity === 'temperature');
  return typeof value === 'number' ? fromUnit(quantity, value, units) : value;
}
