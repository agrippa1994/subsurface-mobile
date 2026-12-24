// AI-generated (Claude)
// The sheet that edits one cylinder of the plan, minus the rendering.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';

import { askGasInfo, coreTanks } from '@/lib/calculators';
import { CylinderUse, formatDepth, PlanDiveMode } from '@/models';
import {
  cylinderInUse,
  patchCylinder,
  PLAN_FILL,
  plannedMaxDepthMm,
  removeCylinder,
  tankPatch,
} from '@/models/planner';
import { gasName } from '@/models/gas';
import type { MixInput } from '@/models/mix-input';

import { usePlanner } from './use-planner';
import { labelled, t } from '@/i18n';

export const USE_OPTIONS: readonly { value: CylinderUse; readonly label: string }[] = [
  labelled({ value: CylinderUse.OcGas }, () => t('diveForm.use.ocGas')),
  labelled({ value: CylinderUse.Diluent }, () => t('diveForm.use.diluent')),
];

export function usePlannerCylinderScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const router = useRouter();
  const { draft, setDraft, units, planner } = usePlanner();
  const cylinder = draft.cylinders.find((candidate) => candidate.key === key) ?? null;

  const maxDepthMm = plannedMaxDepthMm(draft);
  const best = useMemo(
    () =>
      askGasInfo({
        o2Permille: 210,
        o2Narcotic: planner.o2Narcotic,
        surfacePressureMbar: planner.surfacePressureMbar,
        bestMix: {
          depthMm: maxDepthMm,
          bottomPo2Mbar: planner.bottomPo2Mbar,
          bestMixEndMm: planner.bestMixEndMm,
        },
      }).value?.best ?? null,
    [maxDepthMm, planner],
  );

  const patch = (changes: Parameters<typeof patchCylinder>[2]) =>
    setDraft((d) => patchCylinder(d, key, changes));

  return {
    cylinder,
    tankOptions: coreTanks().map(({ name }) => ({ value: name, label: name })),
    fillRange: PLAN_FILL.range(units),
    fill: cylinder ? PLAN_FILL.value(cylinder.fillMbar, units) : 0,
    fillUnit: units.pressure,
    showUse: draft.diveMode === PlanDiveMode.Ccr,
    /** Why the cylinder cannot go, or null if it can. */
    whyNeeded: cylinderInUse(draft, key)
      ? t('plannerScreen.cylinderInUse')
      : draft.cylinders.length === 1
        ? t('plannerScreen.onlyCylinder')
        : null,
    bestLabel: best
      ? t('plannerScreen.bestMix', {
          depth: formatDepth(maxDepthMm, units),
          gas: gasName(best),
        })
      : null,
    applyBest: () => {
      if (best) {
        patch({
          o2Percent: Math.round(best.o2Permille / 10),
          hePercent: Math.round(best.hePermille / 10),
        });
      }
    },
    setTank: (name: string) => {
      const tank = coreTanks().find((candidate) => candidate.name === name);
      if (tank) {
        patch(tankPatch(tank));
      }
    },
    setMix: (change: Partial<MixInput>) => patch(change),
    setFill: (value: number) => patch({ fillMbar: PLAN_FILL.raw(value, units) }),
    setUse: (use: CylinderUse) => patch({ use }),
    remove: () => {
      setDraft((d) => removeCylinder(d, key));
      router.back();
    },
  };
}
