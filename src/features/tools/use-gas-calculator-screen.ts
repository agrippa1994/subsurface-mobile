// AI-generated (Claude)
// Everything the gas calculator does, minus the rendering.
import { useMemo, useState } from 'react';

import { askGasInfo } from '@/lib/calculators';
import {
  GAS_CALCULATOR_DEFAULTS,
  gasInfoInput,
  gasRowLevel,
  hypoxicLine,
  narcoticLabel,
  rowTexts,
  type GasCalculatorInput,
} from '@/models/gas-calculator';
import { gasName } from '@/models/gas';
import { patchMix, type MixInput } from '@/models/mix-input';
import { PLAN_DEPTH, type Water } from '@/models/planner';
import { usePlannerSettings, useUnits } from '@/queries/settings';

export function useGasCalculatorScreen() {
  const units = useUnits();
  const { planner, setPlanner } = usePlannerSettings();
  const [input, setInput] = useState<GasCalculatorInput>(GAS_CALCULATOR_DEFAULTS);

  const { value: info, error } = useMemo(
    () =>
      askGasInfo(
        gasInfoInput(input, {
          o2Narcotic: planner.o2Narcotic,
          surfacePressureMbar: planner.surfacePressureMbar,
          bottomPo2Mbar: planner.bottomPo2Mbar,
          bestMixEndMm: planner.bestMixEndMm,
        }),
      ),
    [input, planner],
  );

  return {
    input,
    units,
    error,
    rows: (info?.rows ?? []).map((row) => ({
      key: row.po2Mbar,
      level: gasRowLevel(row),
      ...rowTexts(row, units),
    })),
    narcoticLabel: narcoticLabel(planner.o2Narcotic),
    o2Narcotic: planner.o2Narcotic,
    hypoxic: info ? hypoxicLine(info.minDepthMm, units) : null,
    bestMix: info?.best ? gasName(info.best) : null,
    bestDepth: PLAN_DEPTH.value(input.bestMixDepthMm, units),
    bestDepthRange: PLAN_DEPTH.range(units),
    bestDepthLabel: `${PLAN_DEPTH.value(input.bestMixDepthMm, units)} ${units.depth}`,
    bottomPo2Text: `${(planner.bottomPo2Mbar / 1000).toFixed(2)} bar`,
    setMix: (change: Partial<MixInput>) => setInput((prev) => patchMix(prev, change)),
    setWater: (water: Water) => setInput((prev) => ({ ...prev, water })),
    setBestDepth: (value: number) =>
      setInput((prev) => ({ ...prev, bestMixDepthMm: PLAN_DEPTH.raw(value, units) })),
    setO2Narcotic: (o2Narcotic: boolean) => setPlanner({ o2Narcotic }),
  };
}
