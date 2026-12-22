// AI-generated (Claude)
// Everything the nitrox calculator screen does, minus the rendering. Both
// variants (index.ios.tsx's native Form and the portable fallback) share it.
//
// The plan is recomputed synchronously on every input change: it is a few
// hundred Buehlmann steps in C++, well under a frame, so there is nothing to
// cache or debounce.

import { useMemo, useState } from 'react';

import { describeError } from '@/models/errors';
import {
  depthFromValue,
  depthLabel,
  depthRange,
  depthValue,
  mixName,
  nitroxFigures,
  NITROX_DEFAULTS,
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

  return {
    input,
    /** The depth in the unit the stepper shows, and the stepper's bounds. */
    depth: depthValue(input.depthMm, units),
    depthRange: depthRange(units),
    depthTitle: `${t('units.quantity.depth')}  ${depthLabel(input, units)}`,
    mixTitle: `${t('toolsScreen.oxygen')}  ${input.o2Percent}%  (${mixName(input.o2Percent)})`,
    /** Null when the core refused the input; `error` then says why. */
    figures: result.figures,
    error: result.error ?? t('toolsScreen.unavailable'),
    ndlNote: t('toolsScreen.ndlFooter', gf),
    setO2Percent: (o2Percent: number) => setInput((prev) => ({ ...prev, o2Percent })),
    setDepth: (value: number) =>
      setInput((prev) => ({ ...prev, depthMm: depthFromValue(value, units) })),
    setMaxPo2Mbar: (maxPo2Mbar: number) => setInput((prev) => ({ ...prev, maxPo2Mbar })),
    setWater: (water: Water) => setInput((prev) => ({ ...prev, water })),
  };
}
