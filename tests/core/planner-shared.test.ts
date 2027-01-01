// AI-generated (Claude)
// subsurface/tests/testplannershared.cpp. Its subject, the desktop's glue between the settings
// and QML, is not in this app. What is left of test_gas are the conversions behind it, with the
// same numbers. test_planning and test_notes are empty there as well. sacfactor and the pO2
// limits are stored as they are entered but for a power of ten, without code of the core.

import { afterEach, describe, expect, it } from 'vitest';

import { IMPERIAL_UNITS, prefs, SI_UNITS } from '../../modules/ssrf-core/src/core/prefs';
import {
  mlToCuft,
  mmToFeet,
  unitsToDepth,
  unitsToSac,
} from '../../modules/ssrf-core/src/core/units';

afterEach(() => {
  prefs.units = { ...SI_UNITS };
});

describe('test_gas in metres', () => {
  it.each([
    [30, 30000],
    [5, 5000],
  ])('takes a SAC of %d l as %d ml', (litres, ml) => {
    expect(unitsToSac(litres)).toBe(ml);
  });

  it.each([
    [16, 16000],
    [7, 7000],
  ])('takes a best mix END of %d m as %d mm', (metres, mm) => {
    expect(unitsToDepth(metres)).toBe(mm);
  });
});

describe('test_gas in feet', () => {
  // The mobile app of Subsurface shows hundredths of a cubic foot.
  it.each([
    [0.9, 255],
    [0.01, 3],
  ])('takes a SAC of %d hundredths of a cuft as %d ml', (hundredths, ml) => {
    prefs.units = { ...IMPERIAL_UNITS };
    expect(unitsToSac(hundredths / 100)).toBe(ml);
  });

  it.each([
    [2830, 9],
    [16000, 56],
    [11500, 40],
    [19800, 69],
  ])('shows a SAC of %d ml as %d hundredths of a cuft', (ml, hundredths) => {
    expect(Math.trunc(mlToCuft(ml) * 100)).toBe(hundredths);
  });

  it.each([
    [33, 10058],
    [27, 8230],
  ])('takes a best mix END of %d ft as %d mm', (feet, mm) => {
    prefs.units = { ...IMPERIAL_UNITS };
    expect(unitsToDepth(feet)).toBe(mm);
  });

  it.each([
    [11000, 36],
    [7000, 23],
  ])('shows a best mix END of %d mm as %d ft', (mm, feet) => {
    expect(Math.round(mmToFeet(mm))).toBe(feet);
  });
});
