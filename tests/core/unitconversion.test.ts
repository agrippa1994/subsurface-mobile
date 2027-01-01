// AI-generated (Claude)
// Port of subsurface/tests/testunitconversion.cpp.

import { describe, expect, it } from 'vitest';

import { nearlyEqual } from '../../modules/ssrf-core/src/core/subsurface-float';
import {
  ATM_MBAR,
  barToAtm,
  cToMkelvin,
  cuftToL,
  feetToMm,
  fToMkelvin,
  gramsToLbs,
  lbsToGrams,
  mbarToAtm,
  mbarToPsi,
  mkelvinToC,
  mkelvinToF,
  mlToCuft,
  mmToFeet,
  psiToBar,
  psiToMbar,
} from '../../modules/ssrf-core/src/core/units';

describe('unit conversions', () => {
  it.each([
    [gramsToLbs, 1000, 2.204586],
    [mlToCuft, 1000, 0.0353147],
    [cuftToL, 1, 28.316847],
    [mmToFeet, 1000, 3.28084],
    [mkelvinToC, 647000, 373.85],
    [mkelvinToF, 647000, 704.93],
    [psiToBar, 14.6959488, 1.01325],
    [mbarToPsi, ATM_MBAR, 14.6923228594],
    [barToAtm, 1.013, 1.0],
    [mbarToAtm, 1013, 1.0],
    [mbarToPsi, 1013, 14.6923228594],
  ] as const)('$0.name($1)', (convert, value, expected) => {
    expect(nearlyEqual(convert(value), expected)).toBe(true);
  });

  it.each([
    [lbsToGrams, 1, 454],
    [feetToMm, 1, 305],
    [fToMkelvin, 704.93, 647000],
    [cToMkelvin, 373.85, 647000],
    [psiToMbar, 14.6959488, 1013],
  ] as const)('$0.name($1) is rounded', (convert, value, expected) => {
    expect(convert(value)).toBe(expected);
  });
});
