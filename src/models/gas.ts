// AI-generated (Claude)
// What a gas is called: by one rule, the core's own (gasmix_is_air(), gasmix_is_oxygen() and
// gasmix::name() in core/gas.cpp), whatever names it. And how a pO2 is written.

import { decimals, t } from '@/i18n';

/** Permille, as the core has a mix. An oxygen fraction of 0 is its way to say air. */
export type Mix = { o2Permille: number; hePermille: number };

const O2_IN_AIR_PERMILLE = 209;
const PURE_OXYGEN_PERMILLE = 990;

/** A mix in whole percents, as the planner and the calculators have it. */
export function mixOf(o2Percent: number, hePercent = 0): Mix {
  return { o2Permille: o2Percent * 10, hePermille: hePercent * 10 };
}

function name(mix: Mix, air: string, oxygen: string): string {
  const permille = mix.o2Permille || O2_IN_AIR_PERMILLE;
  const o2 = Math.round(permille / 10);
  const he = Math.round(mix.hePermille / 10);
  if (he > 0) {
    return `Trimix ${o2}/${he}`;
  }
  if (Math.abs(permille - O2_IN_AIR_PERMILLE) <= 1) {
    return air;
  }
  return permille >= PURE_OXYGEN_PERMILLE ? oxygen : `EAN${o2}`;
}

/** "Air", "EAN32", "Oxygen", "Trimix 18/45", in the app's language. */
export function gasName(mix: Mix): string {
  return name(mix, t('units.gas.air'), t('units.gas.oxygen'));
}

/**
 * The same in English, for what leaves the app. Apple Health has these names in the workouts
 * already written, and a dive whose text changes is written again.
 */
export function englishGasName(mix: Mix): string {
  return name(mix, 'Air', 'Oxygen');
}

/** "1.40 bar". A pO2 is in bar whatever the diver has tank pressures in. */
export function formatPo2(mbar: number): string {
  return `${decimals((mbar / 1000).toFixed(2))} bar`;
}
