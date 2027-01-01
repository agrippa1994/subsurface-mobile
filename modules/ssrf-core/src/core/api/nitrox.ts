// AI-generated (Claude)
// Port of bindings/nitrox.cpp: the nitrox calculator of the Tools tab.

import type { NitroxPlan } from '../../SsrfCore.types';
import { addSegment, clearDeco, decoAllowedDepth, DecoState, tissueToleranceCalc } from '../deco';
import { bestO2, depthToBar, depthToMbar, gasMod, getSurfacePressure } from '../dive';
import { DiveMode, type GasMix } from '../gas';
import { Dive } from '../model';
import { lrint } from '../numeric';
import { withPrefs } from '../prefs';
import { ATM_MBAR, FRESHWATER_SALINITY, O2_IN_AIR, SEAWATER_SALINITY } from '../units';
import { getInt, requireInt, type Args } from './args';
import { applyGradientFactors } from './gradient-factors';

// What an open-circuit dive can sensibly ask about. Above 3 m the profile has no NDL either.
const MIN_DEPTH_MM = 3000;
const MAX_DEPTH_MM = 100000;
const MIN_PO2_MBAR = 1000;
const MAX_PO2_MBAR = 1600;

// The NDL is searched in whole minutes, as the profile does. Past the cap it is a question of
// gas and not of deco.
const NDL_STEP_SEC = 60;
const NDL_CAP_SEC = 300 * 60;

/**
 * The minutes of a square dive without a ceiling, starting with clean tissues, or null for no
 * practical limit. It is what the profile calculates at each sample, calculateNdlTts().
 */
function squareNdlMinutes(dive: Dive, depth: number, mix: GasMix): number | null {
  const ds = new DecoState();
  const surface = getSurfacePressure(dive) / 1000.0;
  clearDeco(ds, surface, false);
  const ambient = depthToBar(dive, depth);
  for (let sec = 0; sec < NDL_CAP_SEC; sec += NDL_STEP_SEC) {
    addSegment(ds, ambient, mix, NDL_STEP_SEC, 0, DiveMode.OC, 0, false);
    const tolerance = tissueToleranceCalc(ds, dive, ambient, false);
    if (decoAllowedDepth(tolerance, surface, dive, true) > 0) return sec / 60;
  }
  return null;
}

/**
 * For one mix the maximum operating depth at the working pO2 and at the 1.6 bar contingency
 * limit, the best mix for the planned depth, the pO2 there, and the no-decompression limit,
 * beside the same limit on air.
 */
export function nitroxPlan(args: Args): NitroxPlan {
  const depth = requireInt(args, 'depthMm', MIN_DEPTH_MM, MAX_DEPTH_MM);
  const o2 = requireInt(args, 'o2Permille', 210, 1000);
  const maxPo2 = getInt(args, 'maxPo2Mbar', 1400, MIN_PO2_MBAR, MAX_PO2_MBAR);
  const salinity = getInt(
    args,
    'salinity',
    SEAWATER_SALINITY,
    FRESHWATER_SALINITY,
    SEAWATER_SALINITY,
  );
  applyGradientFactors(args);

  // Only carries the surface pressure and the salinity, for the conversions.
  const dive = new Dive();
  dive.surfacePressure = ATM_MBAR;
  dive.dcs[0].surfacePressure = ATM_MBAR;
  dive.dcs[0].salinity = salinity;

  const nitrox: GasMix = { o2, he: 0 };
  const air: GasMix = { o2: O2_IN_AIR, he: 0 };
  const ambient = depthToMbar(dive, depth);
  return {
    modMm: gasMod(dive, nitrox, maxPo2, 1),
    contingencyModMm: gasMod(dive, nitrox, 1600, 1),
    bestMixPermille: withPrefs({ modpO2: maxPo2 / 1000.0 }, () => bestO2(dive, depth, false)),
    ambientMbar: ambient,
    po2Mbar: lrint((ambient * o2) / 1000.0),
    ndlMin: squareNdlMinutes(dive, depth, nitrox),
    airNdlMin: squareNdlMinutes(dive, depth, air),
    airModMm: gasMod(dive, air, maxPo2, 1),
  };
}
