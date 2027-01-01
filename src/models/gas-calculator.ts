// AI-generated (Claude)
// The gas calculator on the Tools tab, minus the rendering. Every depth comes from
// the core through `gasInfo` (modules/ssrf-core/src/core/api/planner.ts).

import type { GasInfoInput, GasInfoRow } from './index';
import type { MixInput } from './mix-input';
import { WATER_SALINITY, type Water } from './planner';
import { formatDepthLimit, type Units } from './units';
import { decimals, t } from '@/i18n';

export type GasCalculatorInput = MixInput & {
  water: Water;
  /** The depth the best mix is for. */
  bestMixDepthMm: number;
};

export const GAS_CALCULATOR_DEFAULTS: GasCalculatorInput = {
  o2Percent: 21,
  hePercent: 0,
  water: 'salt',
  bestMixDepthMm: 40000,
};

export function gasInfoInput(
  input: GasCalculatorInput,
  options: { o2Narcotic: boolean; surfacePressureMbar: number; bottomPo2Mbar: number; bestMixEndMm: number },
): GasInfoInput {
  return {
    o2Permille: input.o2Percent * 10,
    hePermille: input.hePercent * 10,
    o2Narcotic: options.o2Narcotic,
    salinity: WATER_SALINITY[input.water],
    surfacePressureMbar: options.surfacePressureMbar,
    bestMix: {
      depthMm: input.bestMixDepthMm,
      bottomPo2Mbar: options.bottomPo2Mbar,
      bestMixEndMm: options.bestMixEndMm,
    },
  };
}

export type GasRowLevel = 'working' | 'contingency' | 'beyond';

/** Up to 1.4 bar is a working limit, up to 1.6 a contingency one; past that it is a warning. */
export function gasRowLevel(row: GasInfoRow): GasRowLevel {
  if (row.po2Mbar <= 1400) {
    return 'working';
  }
  return row.po2Mbar <= 1600 ? 'contingency' : 'beyond';
}

/**
 * The MOD rounded down, like every MOD in this app: a limit must not be shown past
 * itself. The END or EAD rounded up, for the same reason: it must not read better than it is.
 */
export function rowTexts(
  row: GasInfoRow,
  units: Units,
): { po2: string; mod: string; narcotic: string } {
  return {
    po2: `${decimals((row.po2Mbar / 1000).toFixed(1))} bar`,
    mod: formatDepthLimit(row.modMm, units, 'down'),
    narcotic: formatDepthLimit(row.narcoticDepthMm, units, 'up'),
  };
}

export function narcoticLabel(o2Narcotic: boolean): string {
  return o2Narcotic ? t('gasCalculator.endAtMod') : t('gasCalculator.eadAtMod');
}

/** Only for a mix that is hypoxic at the surface. */
export function hypoxicLine(minDepthMm: number, units: Units): string | null {
  if (minDepthMm <= 0) {
    return null;
  }
  return t('gasCalculator.hypoxic', { depth: formatDepthLimit(minDepthMm, units, 'up') });
}
