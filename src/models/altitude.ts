// AI-generated (Claude)
// Altitudes, as the diver sets them. The air pressure up there is the core's to say
// (`surfacePressureAt`, lib/calculators.ts).

import { unitStepper, type UnitStepper } from './unit-stepper';

/** From sea level up to `max`, in the steps of a map. */
function altitudeStepper(max: { m: number; ft: number }): UnitStepper {
  return unitStepper('depth', {
    m: { min: 0, max: max.m, step: 50 },
    ft: { min: 0, max: max.ft, step: 150 },
  });
}

/** Up to the lowest pressure the planner takes, 689 mbar (SURFACE_PRESSURE_RANGE). */
export const PLANNER_ALTITUDE = altitudeStepper({ m: 3000, ft: 9750 });

/** Up to near the lowest pressure surface GF takes, 500 mbar (modules/ssrf-core/src/core/api/surface-gf.ts). */
export const SURFACE_GF_ALTITUDE = altitudeStepper({ m: 5000, ft: 16350 });
