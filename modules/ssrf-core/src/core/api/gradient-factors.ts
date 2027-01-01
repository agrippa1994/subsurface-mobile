// AI-generated (Claude)
// Port of bindings/gradient-factors.cpp: the gradient factors of a call, given to the core.

import { setGf } from '../deco';
import { clamp } from '../numeric';
import { getInt, type Args } from './args';

// In percent, the range the desktop's preferences allow. Anything else is a typo.
const GF_MIN = 10;
const GF_MAX = 150;

/**
 * Takes gfLow and gfHigh, or else the core's defaults. setGf() is global, so every call that
 * plots sets them: the caller alone decides what a plot shows.
 */
export function applyGradientFactors(args: Args): void {
  const gfLow = clamp(getInt(args, 'gfLow', 30), GF_MIN, GF_MAX);
  const gfHigh = clamp(getInt(args, 'gfHigh', 75), GF_MIN, GF_MAX);
  // A low factor above the high one has no meaning: both are the low one then.
  setGf(gfLow, Math.max(gfLow, gfHigh));
}
