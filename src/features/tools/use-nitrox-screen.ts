// AI-generated (Claude)
// Everything the nitrox calculator screen does, minus the rendering.
//
// A plan is a few hundred Buehlmann steps in the core, well under a frame, so there is
// nothing to cache or debounce.

import { useMemo, useState } from 'react';

import { askNitroxPlan } from '@/lib/calculators';
import {
  nitroxFigures,
  NITROX_DEFAULTS,
  NITROX_DEPTH,
  planInput,
  type NitroxInput,
} from '@/models/nitrox';
import { gasName, mixOf } from '@/models/gas';
import { type Water } from '@/models/planner';
import { useGradientFactors, useUnits } from '@/queries/settings';
import { t } from '@/i18n';

export function useNitroxScreen() {
  const [input, setInput] = useState<NitroxInput>(NITROX_DEFAULTS);
  const units = useUnits();
  const gf = useGradientFactors();

  const { value: plan, error } = useMemo(() => askNitroxPlan(planInput(input, gf)), [input, gf]);
  const depth = NITROX_DEPTH.value(input.depthMm, units);

  return {
    input,
    /** The depth in the unit the stepper shows, and the stepper's bounds. */
    depth,
    depthRange: NITROX_DEPTH.range(units),
    depthTitle: `${t('units.quantity.depth')}  ${NITROX_DEPTH.format(depth, units)}`,
    mixTitle: `${t('toolsScreen.oxygen')}  ${input.o2Percent}%  (${gasName(mixOf(input.o2Percent))})`,
    /** Null when the core refused the input; `error` then says why. */
    figures: plan && nitroxFigures(input, plan, units),
    error: error ?? t('toolsScreen.unavailable'),
    ndlNote: t('toolsScreen.ndlFooter', gf),
    setO2Percent: (o2Percent: number) => setInput((prev) => ({ ...prev, o2Percent })),
    setDepth: (value: number) =>
      setInput((prev) => ({ ...prev, depthMm: NITROX_DEPTH.raw(value, units) })),
    setMaxPo2Mbar: (maxPo2Mbar: number) => setInput((prev) => ({ ...prev, maxPo2Mbar })),
    setWater: (water: Water) => setInput((prev) => ({ ...prev, water })),
  };
}
