// AI-generated (Claude)
// Unit conversion tests. Expected values come from the constants in
// subsurface/core/units.h, so a drift here means the app would display
// something the desktop app does not.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { inGerman } from '../../tests/harness/german';
import {
  IMPERIAL_UNITS,
  METRIC_UNITS,
  formatSac,
  parseUnits,
  unitPreset,
  unitsForSystem,
  unitsSummary,
  celsiusToMkelvin,
  degreesToUdeg,
  feetToMm,
  formatDepth,
  formatDistance,
  formatPressure,
  formatTemperature,
  formatVolume,
  formatWeight,
  gramsToKg,
  gramsToLbs,
  kgToGrams,
  lbsToGrams,
  metersToMm,
  mbarToBar,
  mbarToPsi,
  mkelvinToCelsius,
  mkelvinToFahrenheit,
  mlToCuft,
  mlToLiters,
  mmToFeet,
  mmToMeters,
  psiToMbar,
  udegToDegrees,
  ZERO_C_IN_MKELVIN,
  formatDepthLimit,
  fromUnit,
  inUnit,
  unitLabel,
} from './units';

describe('depth', () => {
  it('converts mm to metres and feet', () => {
    expect(mmToMeters(20100)).toBe(20.1);
    expect(mmToFeet(304800)).toBeCloseTo(1000, 1);
    expect(mmToFeet(0)).toBe(0);
  });

  it('round-trips through feet within a millimetre', () => {
    expect(feetToMm(mmToFeet(20100))).toBeCloseTo(20100, -1);
    expect(metersToMm(20.1)).toBe(20100);
  });
});

describe('pressure', () => {
  it('converts mbar to bar and psi', () => {
    expect(mbarToBar(227527)).toBe(227.527);
    // 1 bar is 14.5037738 psi.
    expect(mbarToPsi(1000)).toBeCloseTo(14.5037738, 6);
  });

  it('round-trips through psi', () => {
    expect(psiToMbar(mbarToPsi(206843))).toBeCloseTo(206843, -1);
  });
});

describe('temperature', () => {
  it('uses the core zero point', () => {
    expect(ZERO_C_IN_MKELVIN).toBe(273150);
    expect(mkelvinToCelsius(293150)).toBe(20);
    expect(mkelvinToCelsius(ZERO_C_IN_MKELVIN)).toBe(0);
  });

  it('converts to Fahrenheit', () => {
    expect(mkelvinToFahrenheit(ZERO_C_IN_MKELVIN)).toBeCloseTo(32, 2);
    expect(mkelvinToFahrenheit(293150)).toBeCloseTo(68, 2);
  });

  it('round-trips Celsius', () => {
    expect(celsiusToMkelvin(20)).toBe(293150);
    expect(mkelvinToCelsius(celsiusToMkelvin(6))).toBe(6);
  });
});

describe('volume and weight', () => {
  it('converts millilitres', () => {
    expect(mlToLiters(15000)).toBe(15);
    // An AL80 is 11.1 l, i.e. about 80 cuft - hence the name.
    expect(mlToCuft(11100)).toBeCloseTo(0.392, 3);
    expect(mlToCuft(2265348)).toBeCloseTo(80, 1);
  });

  it('converts grams', () => {
    expect(gramsToKg(4500)).toBe(4.5);
    expect(gramsToLbs(453.6 * 10)).toBeCloseTo(10, 6);
  });

  it('converts back to grams, landing on the gram it came from', () => {
    expect(kgToGrams(4.5)).toBe(4500);
    expect(lbsToGrams(10)).toBe(4536);
    expect(kgToGrams(gramsToKg(6000))).toBe(6000);
    expect(lbsToGrams(gramsToLbs(6000))).toBe(6000);
  });
});

describe('coordinates', () => {
  it('converts microdegrees', () => {
    expect(udegToDegrees(12488540)).toBe(12.48854);
    expect(degreesToUdeg(-61.49134)).toBe(-61491340);
  });
});

describe('formatting', () => {
  it('formats depth in both systems', () => {
    expect(formatDepth(20100, METRIC_UNITS)).toBe('20.1 m');
    expect(formatDepth(20100, IMPERIAL_UNITS)).toBe('66 ft');
  });

  it('says how far a place is, in feet and miles with depths in feet', () => {
    const metric = [12.4, 999, 1000, 2440, 123_456].map((m) => formatDistance(m, METRIC_UNITS));
    expect(metric).toEqual(['12 m', '999 m', '1 km', '2.4 km', '123 km']);
    const imperial = [100, 804.672, 2414, 200_000].map((m) => formatDistance(m, IMPERIAL_UNITS));
    expect(imperial).toEqual(['328 ft', '0.5 mi', '1.5 mi', '124 mi']);
  });

  it('formats pressure in both systems', () => {
    expect(formatPressure(227527, METRIC_UNITS)).toBe('228 bar');
    expect(formatPressure(227527, IMPERIAL_UNITS)).toBe('3300 psi');
  });

  it('formats temperature in both systems', () => {
    expect(formatTemperature(293150, METRIC_UNITS)).toBe('20 C');
    expect(formatTemperature(293150, IMPERIAL_UNITS)).toBe('68 F');
  });

  it('formats volume and weight', () => {
    expect(formatVolume(15000, METRIC_UNITS)).toBe('15 l');
    expect(formatWeight(4500, METRIC_UNITS)).toBe('4.5 kg');
    expect(formatWeight(4536, IMPERIAL_UNITS)).toBe('10 lbs');
  });

  it('writes the comma in German', () => {
    inGerman(() => {
      expect(formatDepth(20100, METRIC_UNITS)).toBe('20,1 m');
      expect(formatTemperature(291650, METRIC_UNITS)).toBe('18,5 C');
      expect(formatVolume(11100, METRIC_UNITS)).toBe('11,1 l');
      expect(formatWeight(4500, METRIC_UNITS)).toBe('4,5 kg');
      expect(formatSac(14200, METRIC_UNITS)).toBe('14,2 l/min');
      expect(formatSac(15000, IMPERIAL_UNITS)).toBe('0,53 cuft/min');
      expect(formatDistance(2440, METRIC_UNITS)).toBe('2,4 km');
    });
  });
});

describe('units chosen one by one', () => {
  const FEET_AND_BAR = { ...METRIC_UNITS, depth: 'ft' } as const;

  it('formats each quantity in its own unit', () => {
    expect(formatDepth(20100, FEET_AND_BAR)).toBe('66 ft');
    expect(formatPressure(227527, FEET_AND_BAR)).toBe('228 bar');
    expect(formatVolume(15000, FEET_AND_BAR)).toBe('15 l');
    expect(formatTemperature(293150, { ...METRIC_UNITS, temperature: 'F' })).toBe('68 F');
    expect(formatWeight(4536, { ...METRIC_UNITS, weight: 'lbs' })).toBe('10 lbs');
    expect(formatPressure(227527, { ...METRIC_UNITS, pressure: 'psi' })).toBe('3300 psi');
    expect(formatDepth(20100, { ...IMPERIAL_UNITS, depth: 'm' })).toBe('20.1 m');
  });

  it('follows the volume unit for a SAC', () => {
    expect(formatSac(15000, { ...METRIC_UNITS, volume: 'cuft' })).toBe('0.53 cuft/min');
    expect(formatSac(15000, { ...IMPERIAL_UNITS, volume: 'l' })).toBe('15 l/min');
  });

  it('names a preset, or neither', () => {
    expect(unitPreset(METRIC_UNITS)).toBe('metric');
    expect(unitPreset(IMPERIAL_UNITS)).toBe('imperial');
    expect(unitPreset(FEET_AND_BAR)).toBe('personalized');
    expect(unitsForSystem('imperial')).toEqual(IMPERIAL_UNITS);
  });

  it('reads units leniently, a quantity at a time', () => {
    expect(parseUnits(null)).toEqual(METRIC_UNITS);
    expect(parseUnits({ depth: 'ft', weight: 'stone' })).toEqual({ ...METRIC_UNITS, depth: 'ft' });
    expect(parseUnits({ pressure: 'bar' }, IMPERIAL_UNITS)).toEqual({ ...IMPERIAL_UNITS, pressure: 'bar' });
  });

  it('summarises the units for a footer', () => {
    expect(unitsSummary(METRIC_UNITS)).toBe('Meters, bar, liters, Celsius, kilograms.');
    expect(unitsSummary(FEET_AND_BAR)).toBe('Feet, bar, liters, Celsius, kilograms.');
  });
});

describe('by quantity', () => {
  it('goes to the unit chosen and back, for each on its own', () => {
    for (const units of [METRIC_UNITS, IMPERIAL_UNITS]) {
      for (const [quantity, raw] of [
        ['depth', 18288],
        ['pressure', 206843],
        ['volume', 11094],
        ['temperature', 291150],
        ['weight', 5443],
      ] as const) {
        expect(fromUnit(quantity, inUnit(quantity, raw, units), units)).toBe(raw);
      }
    }
    expect(inUnit('temperature', 291150, { ...METRIC_UNITS, temperature: 'F' })).toBeCloseTo(64.4);
    expect(unitLabel('pressure', { ...METRIC_UNITS, pressure: 'psi' })).toBe('psi');
  });

  it('never rounds a limit past itself', () => {
    expect(formatDepthLimit(33999, METRIC_UNITS, 'down')).toBe('33 m');
    expect(formatDepthLimit(33001, METRIC_UNITS, 'up')).toBe('34 m');
    expect(formatDepthLimit(33273, IMPERIAL_UNITS, 'down')).toBe('109 ft');
  });
});

describe('no screen reads a bare unit system', () => {
  // Every formatter takes Units. A component that went back to the unit system
  // - `settings.unitSystem`, `useUnitSystem()`, `=== 'imperial'` - would show
  // feet where the diver chose feet only for depth. The two files allowed to
  // name the presets are the units model and the settings file format.
  const root = join(__dirname, '..');
  const allowed = new Set([join(root, 'models/units.ts'), join(root, 'models/settings.ts')]);

  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        return sources(path);
      }
      return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !allowed.has(path) ? [path] : [];
    });
  }

  it('finds no unitSystem read outside the units model and the settings file', () => {
    const offenders = sources(root).flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => /\bunitSystem\b|useUnitSystem|===\s*'imperial'|===\s*'metric'/.test(line))
        .map(({ index }) => `${path.slice(root.length + 1)}:${index + 1}`),
    );
    expect(offenders).toEqual([]);
  });
});
