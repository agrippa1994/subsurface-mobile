// AI-generated (Claude)
// Port of core/units.{h,cpp}. A quantity is a plain integer in the core's base unit: mm,
// mbar, mK, ml, g, s, permille, microdegree. C++ wraps each in a struct of its own; here
// the field's comment in model.ts says which it is.

import { lrint, lround, toInt } from './numeric';
import {
  LengthUnit,
  prefs,
  PressureUnit,
  TemperatureUnit,
  TimeUnit,
  VolumeUnit,
  WeightUnit,
  type Units,
} from './prefs';

export const O2_IN_AIR = 209;
export const N2_IN_AIR = 781;
/** mg per litre */
export const O2_DENSITY = 1331;
export const N2_DENSITY = 1165;
export const HE_DENSITY = 166;
export const ZERO_C_IN_MKELVIN = 273150;
/** g per 10 l */
export const SEAWATER_SALINITY = 10300;
export const EN13319_SALINITY = 10200;
export const BRACKISH_SALINITY = 10100;
export const FRESHWATER_SALINITY = 10000;
/** One atmosphere in mbar, as `1_atm` has it: rounded. */
export const ATM_MBAR = 1013;

export const ftLiteral = (ft: number): number => toInt(lround(ft * 304.8));

export const udegToRadians = (udeg: number): number => (udeg * Math.PI) / (1000000.0 * 180.0);
export const gramsToLbs = (grams: number): number => grams / 453.6;
export const lbsToGrams = (lbs: number): number => lrint(lbs * 453.6);
export const mlToCuft = (ml: number): number => ml / 28316.8466;
export const cuftToL = (cuft: number): number => cuft * 28.3168466;
export const mmToFeet = (mm: number): number => mm * 0.00328084;
export const mToMile = (m: number): number => m / 1609.344;
export const feetToMm = (feet: number): number => lrint(feet * 304.8);
export const mkelvinToC = (mkelvin: number): number => (mkelvin - ZERO_C_IN_MKELVIN) / 1000.0;
export const mkelvinToF = (mkelvin: number): number => (mkelvin * 9) / 5000.0 - 459.67;
export const fToMkelvin = (f: number): number =>
  lrint(((f - 32) * 1000) / 1.8 + ZERO_C_IN_MKELVIN);
export const cToMkelvin = (c: number): number => lrint(c * 1000 + ZERO_C_IN_MKELVIN);
/** From hundredths of a degree. */
export const ccToMkelvin = (c: number): number => lrint(c * 10 + ZERO_C_IN_MKELVIN);
export const psiToBar = (psi: number): number => psi / 14.5037738;
export const psiToMbar = (psi: number): number => lrint(psiToBar(psi) * 1000);
export const mbarToPsi = (mbar: number): number => mbar * 0.0145037738;
export const barToAtm = (bar: number): number => (bar / ATM_MBAR) * 1000;
export const mbarToAtm = (mbar: number): number => mbar / ATM_MBAR;
/** Altitude in mm above sea level, to mbar. */
export const altitudeToPressure = (altitude: number): number =>
  lrint(1013.0 * Math.exp(-altitude / 7800000.0));
/** mbar, to mm above sea level. */
export const pressureToAltitude = (mbar: number): number =>
  toInt(Math.log(1013.0 / mbar) * 7800000);

/** Microdegrees. 0/0 is no location. */
export type Location = { lat: number; lon: number };

export const hasLocation = (loc: Location): boolean => loc.lat !== 0 || loc.lon !== 0;
export const sameLocation = (a: Location, b: Location): boolean =>
  a.lat === b.lat && a.lon === b.lon;
/** From degrees. */
export const createLocation = (lat: number, lon: number): Location => ({
  lat: lrint(lat * 1000000),
  lon: lrint(lon * 1000000),
});

/** Metres between two coordinates. */
export function getDistance(loc1: Location, loc2: Location): number {
  const lat1 = udegToRadians(loc1.lat);
  const lat2 = udegToRadians(loc2.lat);
  const dLat = udegToRadians(loc2.lat - loc1.lat);
  const dLon = udegToRadians(loc2.lon - loc1.lon);
  const raw =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const a = Math.min(Math.max(raw, 0), 1);
  return lrint(6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1.0 - a)));
}

export const getUnits = (): Units => prefs.units;

export const mOrFt = (m: number, ft: number): number =>
  prefs.units.length === LengthUnit.METERS ? m * 1000 : feetToMm(ft);

/** A value in the preferred unit, with how many decimals it is shown with. */
export type InUnit = { value: number; frac: number; unit: string };

export function getPressureUnits(mbar: number): InUnit {
  return prefs.units.pressure === PressureUnit.PSI
    ? { value: lrint(mbarToPsi(mbar)), frac: 0, unit: 'psi' }
    : { value: toInt((mbar + 500) / 1000), frac: 0, unit: 'bar' };
}

export function getTempUnits(mkelvin: number): InUnit {
  return prefs.units.temperature === TemperatureUnit.FAHRENHEIT
    ? { value: mkelvinToF(mkelvin), frac: 1, unit: '°F' }
    : { value: mkelvinToC(mkelvin), frac: 1, unit: '°C' };
}

export function getVolumeUnits(ml: number): InUnit {
  return prefs.units.volume === VolumeUnit.CUFT
    ? { value: mlToCuft(ml), frac: 2, unit: 'cuft' }
    : { value: ml / 1000.0, frac: 1, unit: 'L' };
}

export function getDepthUnits(mm: number): InUnit {
  if (prefs.units.length === LengthUnit.FEET) {
    return { value: mmToFeet(mm), frac: 0, unit: 'ft' };
  }
  const value = mm / 1000.0;
  return { value, frac: value < 20 ? 1 : 0, unit: 'm' };
}

export function getVerticalSpeedUnits(mms: number): InUnit {
  const perMinute = prefs.units.verticalSpeedTime === TimeUnit.MINUTES;
  const factor = perMinute ? 60.0 : 1.0;
  const feet = prefs.units.length === LengthUnit.FEET;
  const value = (feet ? mmToFeet(mms) : mms / 1000.0) * factor;
  return {
    value,
    frac: value < 10 ? 1 : 0,
    unit: `${feet ? 'ft' : 'm'}/${perMinute ? 'min' : 's'}`,
  };
}

export function getWeightUnits(grams: number): InUnit {
  return prefs.units.weight === WeightUnit.LBS
    ? { value: gramsToLbs(grams), frac: 0, unit: 'lbs' }
    : { value: grams / 1000.0, frac: 1, unit: 'kg' };
}

export const unitsToSac = (volume: number): number =>
  lrint(prefs.units.volume === VolumeUnit.CUFT ? cuftToL(volume) * 1000.0 : volume * 1000);

export const unitsToDepth = (depth: number): number =>
  prefs.units.length === LengthUnit.METERS ? lrint(depth * 1000) : feetToMm(depth);
