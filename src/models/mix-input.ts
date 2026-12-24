// AI-generated (Claude)
// A gas mix as the diver sets it, in whole percents: in the gas calculator, and for the
// planner's cylinders.

export type MixInput = { o2Percent: number; hePercent: number };

export const O2_RANGE = { min: 5, max: 100, step: 1 } as const;
export const HE_RANGE = { min: 0, max: 95, step: 1 } as const;

/** The mixes to choose by name. */
export const MIX_PRESETS: readonly MixInput[] = [
  { o2Percent: 21, hePercent: 0 },
  { o2Percent: 32, hePercent: 0 },
  { o2Percent: 36, hePercent: 0 },
  { o2Percent: 50, hePercent: 0 },
  { o2Percent: 100, hePercent: 0 },
  { o2Percent: 21, hePercent: 35 },
  { o2Percent: 18, hePercent: 45 },
];

/**
 * `mix`, or what carries one, with a change to it. A part that was just changed stays what
 * was asked for; the other gives way where the two would be more than all there is.
 */
export function patchMix<T extends MixInput>(mix: T, change: Partial<NoInfer<T>>): T {
  const next = { ...mix, ...change };
  if (next.o2Percent + next.hePercent <= 100) {
    return next;
  }
  return change.hePercent === undefined
    ? { ...next, hePercent: 100 - next.o2Percent }
    : { ...next, o2Percent: 100 - next.hePercent };
}
