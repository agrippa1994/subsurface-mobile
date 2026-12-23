// AI-generated (Claude)
// Everything the gas calculator does, minus the rendering.
import { useMemo, useState } from 'react';

import { askGasInfo } from '@/lib/calculators';
import {
  GAS_CALCULATOR_DEFAULTS,
  gasInfoInput,
  gasRowLevel,
  HE_RANGE,
  hypoxicLine,
  narcoticLabel,
  O2_RANGE,
  rowTexts,
  withHe,
  withO2,
  type GasCalculatorInput,
} from '@/models/gas-calculator';
import { GAS_PRESETS, gasName, PLAN_DEPTH, type Water } from '@/models/planner';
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

  const bestO2 = info?.best ? Math.round(info.best.o2Permille / 10) : null;
  const bestHe = info?.best ? Math.round(info.best.hePermille / 10) : null;

  return {
    input,
    units,
    mix: gasName(input.o2Percent, input.hePercent),
    o2Range: O2_RANGE,
    heRange: HE_RANGE,
    presets: GAS_PRESETS,
    error,
    rows: (info?.rows ?? []).map((row) => ({
      key: row.po2Mbar,
      level: gasRowLevel(row),
      ...rowTexts(row, units),
    })),
    narcoticLabel: narcoticLabel(planner.o2Narcotic),
    o2Narcotic: planner.o2Narcotic,
    hypoxic: info ? hypoxicLine(info.minDepthMm, units) : null,
    bestMix: bestO2 !== null && bestHe !== null ? gasName(bestO2, bestHe) : null,
    bestDepth: PLAN_DEPTH.value(input.bestMixDepthMm, units),
    bestDepthRange: PLAN_DEPTH.range(units),
    bestDepthLabel: `${PLAN_DEPTH.value(input.bestMixDepthMm, units)} ${units.depth}`,
    bottomPo2Text: `${(planner.bottomPo2Mbar / 1000).toFixed(2)} bar`,
    setO2: (o2Percent: number) => setInput((prev) => withO2(prev, o2Percent)),
    setHe: (hePercent: number) => setInput((prev) => withHe(prev, hePercent)),
    setPreset: (label: string) => {
      const preset = GAS_PRESETS.find((candidate) => candidate.label === label);
      if (preset) {
        setInput((prev) => ({ ...prev, o2Percent: preset.o2, hePercent: preset.he }));
      }
    },
    setWater: (water: Water) => setInput((prev) => ({ ...prev, water })),
    setBestDepth: (value: number) =>
      setInput((prev) => ({ ...prev, bestMixDepthMm: PLAN_DEPTH.raw(value, units) })),
    setO2Narcotic: (o2Narcotic: boolean) => setPlanner({ o2Narcotic }),
  };
}
