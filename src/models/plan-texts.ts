// AI-generated (Claude)
// What the core says of a plan, in the app's language.
//
// It writes its warnings into the notes in English (add_plan_to_notes in
// core/plannernotes.cpp). In the notes, which a saved plan keeps, they stay as they are; the
// planner's own screens say them in the diver's language. A sentence that is not listed here
// reads as the core wrote it.

import { decimals, t } from '@/i18n';

const GASES: Readonly<Record<string, () => string>> = {
  Air: () => t('units.gas.air'),
  Oxygen: () => t('units.gas.oxygen'),
};

/** A sentence of the core, and the same in the app's words with the figures it holds. */
const SENTENCES: readonly (readonly [RegExp, (...figures: string[]) => string])[] = [
  [
    /^this is more gas than available in the specified cylinder \(end pressure <= (\S+)\)/,
    (pressure) => t('planner.core.moreThanAvailable', { pressure }),
  ],
  [
    /^not enough reserve for gas sharing on ascent \(end pressure <= (\S+)\)/,
    (pressure) => t('planner.core.noReserve', { pressure }),
  ],
  [
    /^not enough gas for problem solving and ascent at end of dive \(end pressure <= (\S+)\)/,
    (pressure) => t('planner.core.noProblemSolving', { pressure }),
  ],
  [/^Isobaric counterdiffusion conditions exceeded/, () => t('planner.core.counterdiffusion')],
  [
    /^(high|low) pO₂ value (\S+) bar at (\S+) with gas (\S+) at depth (.+)!$/,
    (level, po2, time, gas, depth) =>
      t(level === 'high' ? 'planner.core.highPo2' : 'planner.core.lowPo2', {
        po2: decimals(po2),
        time,
        gas: GASES[gas]?.() ?? gas,
        depth: decimals(depth),
      }),
  ],
  [
    /^This dive exceeds the no-decompression limit for recreational mode/,
    () => t('planner.core.exceedsNdl'),
  ],
  [/^Decompression calculation aborted/, () => t('planner.core.aborted')],
  [/^One or more tanks with a tank use type inappropriate/, () => t('planner.core.wrongUse')],
  [/^No suitable gas for OC bailout/, () => t('planner.core.noBailoutGas')],
  [/^An error occurred during dive plan generation/, () => t('planner.core.failed')],
  [
    /^DISCLAIMER \/ WARNING: THIS IMPLEMENTATION OF THE (\S+) ALGORITHM/,
    (model) => t('planner.core.disclaimer', { model }),
  ],
];

/** A warning out of the notes, or the disclaimer, as a sentence of its own. */
export function planText(text: string): string {
  for (const [pattern, words] of SENTENCES) {
    const match = pattern.exec(text);
    if (match) {
      return words(...match.slice(1));
    }
  }
  // The core writes a warning to follow "Warning:".
  return text.charAt(0).toUpperCase() + text.slice(1);
}
