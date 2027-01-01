// AI-generated (Claude)
// Port of core/gas.{h,cpp} and core/gas-model.cpp.

import { reportError } from './errors';
import { clamp, idiv, toInt } from './numeric';
import { prefs } from './prefs';
import { O2_IN_AIR } from './units';

/** Permille. An o2 of 0 is air, see getO2(). Never changed in place: a new mix is a new object. */
export type GasMix = { readonly o2: number; readonly he: number };

export const GASMIX_INVALID: GasMix = Object.freeze({ o2: -1, he: -1 });
export const GASMIX_AIR: GasMix = Object.freeze({ o2: 0, he: 0 });

export enum DiveMode {
  OC,
  CCR,
  PSCR,
  FREEDIVE,
  NUM_DIVEMODE,
  UNDEF_COMP_TYPE,
}

export const isRebreatherMode = (mode: DiveMode): boolean =>
  mode === DiveMode.CCR || mode === DiveMode.PSCR;

export enum GasComponent {
  N2,
  HE,
  O2,
}

export enum GasType {
  AIR,
  NITROX,
  HYPOXIC_TRIMIX,
  NORMOXIC_TRIMIX,
  HYPEROXIC_TRIMIX,
  OXYGEN,
}

/** Some computers report oxygen as 99%. */
const PURE_OXYGEN_PERMILLE = 990;

export const getO2 = (mix: GasMix): number => mix.o2 || O2_IN_AIR;
export const getHe = (mix: GasMix): number => mix.he;
export const getN2 = (mix: GasMix): number => 1000 - getO2(mix) - mix.he;

export const gasmixIsInvalid = (mix: GasMix): boolean => mix.o2 < 0;

export function gasmixIsAir(mix: GasMix): boolean {
  const o2 = getO2(mix);
  return mix.he === 0 && o2 >= O2_IN_AIR - 1 && o2 <= O2_IN_AIR + 1;
}

export function sameGasmix(a: GasMix, b: GasMix): boolean {
  if (gasmixIsInvalid(a) || gasmixIsInvalid(b)) return false;
  if (gasmixIsAir(a) && gasmixIsAir(b)) return true;
  return getO2(a) === getO2(b) && a.he === b.he;
}

/** Air as no mix at all, and a mix that cannot be as air. */
export function sanitizeGasmix(mix: GasMix): GasMix {
  const o2 = getO2(mix) >>> 0;
  const he = mix.he >>> 0;
  if (!he && gasmixIsAir(mix)) return mix.o2 === 0 ? mix : GASMIX_AIR;
  if (o2 <= 1000 && he <= 1000 && o2 + he <= 1000) return mix;
  reportError(`Odd gasmix: ${o2} O2 ${he} He, switched to air.`);
  return GASMIX_AIR;
}

export function gasmixDistance(a: GasMix, b: GasMix): number {
  const o2 = getO2(a) - getO2(b);
  const he = a.he - b.he;
  return he * he + o2 * o2;
}

export type IcdData = { dN2: number; dHe: number };

/** Rule of fifths. Whether the switch exceeds it, and by how much each inert gas changes. */
export function isobaricCounterdiffusion(
  from: GasMix,
  to: GasMix,
): { exceeded: boolean; icd: IcdData } {
  if (!prefs.showIcd) return { exceeded: false, icd: { dN2: 0, dHe: 0 } };
  const icd = { dN2: getN2(to) - getN2(from), dHe: to.he - from.he };
  return { exceeded: from.he > 0 && icd.dN2 > 0 && icd.dHe < 0 && 5 * icd.dN2 > -icd.dHe, icd };
}

export function getGasComponentFraction(mix: GasMix, component: GasComponent): number {
  switch (component) {
    case GasComponent.O2:
      return getO2(mix);
    case GasComponent.N2:
      return getN2(mix);
    case GasComponent.HE:
      return mix.he;
  }
}

/** O2 pressure in mbar of a PSCR in steady state. The ambient pressure is in bar. */
export function pscrO2(ambBar: number, mix: GasMix): number {
  const o2 = toInt(
    getO2(mix) * ambBar -
      (((1.0 - getO2(mix) / 1000.0) * prefs.o2consumption) /
        (prefs.bottomsac * prefs.pscrRatio)) *
        1000000,
  );
  return o2 < 0 ? 0 : o2;
}

/** bar */
export type GasPressures = { o2: number; n2: number; he: number };

export function fillPressures(
  ambBar: number,
  mix: GasMix,
  po2: number,
  mode: DiveMode,
): GasPressures {
  const o2 = getO2(mix);
  if (mode !== DiveMode.OC && po2) {
    if (po2 >= ambBar) return { o2: ambBar, n2: 0, he: 0 };
    if (o2 === 1000) return { o2: po2, n2: 0, he: 0 };
    const he = ((ambBar - po2) * mix.he) / (1000 - o2);
    return { o2: po2, n2: ambBar - po2 - he, he };
  }
  if (mode === DiveMode.PSCR) {
    const po2Scr = pscrO2(ambBar, mix) / 1000.0;
    if (o2 === 1000) return { o2: po2Scr, n2: 0, he: 0 };
    return {
      o2: po2Scr,
      he: ((ambBar - po2Scr) * mix.he) / (1000.0 - o2),
      n2: ((ambBar - po2Scr) * getN2(mix)) / (1000.0 - o2),
    };
  }
  return {
    o2: (o2 / 1000.0) * ambBar,
    he: (mix.he / 1000.0) * ambBar,
    n2: (getN2(mix) / 1000.0) * ambBar,
  };
}

export function gasmixToType(mix: GasMix): GasType {
  const o2 = getO2(mix);
  if (gasmixIsAir(mix)) return GasType.AIR;
  if (o2 >= PURE_OXYGEN_PERMILLE) return GasType.OXYGEN;
  if (mix.he === 0) return o2 >= 230 ? GasType.NITROX : GasType.AIR;
  if (o2 <= 180) return GasType.HYPOXIC_TRIMIX;
  return o2 <= 230 ? GasType.NORMOXIC_TRIMIX : GasType.HYPEROXIC_TRIMIX;
}

export const gasmixIsOxygen = (mix: GasMix): boolean => gasmixToType(mix) === GasType.OXYGEN;

const GASTYPE_NAMES = [
  'Air',
  'Nitrox',
  'Hypoxic Trimix',
  'Normoxic Trimix',
  'Hyperoxic Trimix',
  'Oxygen',
];

export const gastypeName = (type: GasType): string => GASTYPE_NAMES[type] ?? '';

/** `gasmix::name()` */
export function gasName(mix: GasMix): string {
  if (mix.he < 0 || getO2(mix) < 0) return 'invalid gas';
  if (gasmixIsAir(mix)) return gastypeName(GasType.AIR);
  if (gasmixIsOxygen(mix)) return gastypeName(GasType.OXYGEN);
  const o2 = idiv(getO2(mix) + 5, 10);
  return mix.he === 0 ? `EAN${o2}` : `(${o2}/${idiv(mix.he + 5, 10)})`;
}

// Cubic virial coefficients, from Perry's Chemical Engineers' Handbook, 7th edition. The
// curve is fitted for 0 to 500 bar.
const virialM1 = (a: number, b: number, c: number, x: number): number =>
  x * a + x * x * b + x * x * x * c;

/** Z = pV/nRT */
export function gasCompressibilityFactor(mix: GasMix, pressure: number): number {
  const bar = clamp(pressure, 0.0, 500.0);
  const o2 = getO2(mix);
  const he = mix.he;
  const z =
    virialM1(-7.18092073703e-4, 2.81852572808e-6, -1.50290620492e-9, bar) * o2 +
    virialM1(4.87320026468e-4, -8.83632921053e-8, 5.33304543646e-11, bar) * he +
    virialM1(-2.19260353292e-4, 2.92844845532e-6, -2.07613482075e-9, bar) * (1000 - o2 - he);
  return z * 0.001 + 1.0;
}

/** The pressure after `volume1` at `p1` bar takes up `volume2`. */
export function isothermalPressure(
  mix: GasMix,
  p1: number,
  volume1: number,
  volume2: number,
): number {
  const ideal = (p1 * volume1) / volume2 / gasCompressibilityFactor(mix, p1);
  return ideal * gasCompressibilityFactor(mix, ideal);
}
