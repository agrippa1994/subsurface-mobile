// AI-generated (Claude)
// Everything the nitrox calculator screen does, minus the rendering. Both
// variants (the native Form and nitrox.android.tsx) share it.
//
// The plan is recomputed synchronously on every input change: it is a few
// hundred Buehlmann steps in C++, well under a frame, so there is nothing to
// cache or debounce.

import { useMemo, useState } from 'react';

import { describeError } from '@/models/errors';
import {
  mixName,
  nitroxFigures,
  NITROX_DEFAULTS,
  NITROX_DEPTH,
  planInput,
  type NitroxInput,
  type Water,
} from '@/models/nitrox';
import { useGradientFactors, useUnits } from '@/queries/settings';
import { t } from '@/i18n';

import { nitroxPlan } from '../../../modules/ssrf-core/src';

export function useNitroxScreen() {
  const [input, setInput] = useState<NitroxInput>(NITROX_DEFAULTS);
  const units = useUnits();
  const gf = useGradientFactors();

  const result = useMemo(() => {
    try {
      return { figures: nitroxFigures(input, nitroxPlan(planInput(input, gf)), units), error: null };
    } catch (error) {
      return { figures: null, error: describeError(error).message };
    }
  }, [input, gf, units]);

  const depth = NITROX_DEPTH.value(input.depthMm, units);

  return {
    input,
    /** The depth in the unit the stepper shows, and the stepper's bounds. */
    depth,
    depthRange: NITROX_DEPTH.range(units),
    depthTitle: `${t('units.quantity.depth')}  ${NITROX_DEPTH.format(depth, units)}`,
    mixTitle: `${t('toolsScreen.oxygen')}  ${input.o2Percent}%  (${mixName(input.o2Percent)})`,
    /** Null when the core refused the input; `error` then says why. */
    figures: result.figures,
    error: result.error ?? t('toolsScreen.unavailable'),
    ndlNote: t('toolsScreen.ndlFooter', gf),
    setO2Percent: (o2Percent: number) => setInput((prev) => ({ ...prev, o2Percent })),
    setDepth: (value: number) =>
      setInput((prev) => ({ ...prev, depthMm: NITROX_DEPTH.raw(value, units) })),
    setMaxPo2Mbar: (maxPo2Mbar: number) => setInput((prev) => ({ ...prev, maxPo2Mbar })),
    setWater: (water: Water) => setInput((prev) => ({ ...prev, water })),
  };
}
