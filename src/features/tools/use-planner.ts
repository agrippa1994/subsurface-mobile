// AI-generated (Claude)
// The planner's state and its result, shared by every planner screen.
//
// The plan is worked out synchronously during render, from the draft, the settings
// and the logbook (whose dives are part of the calculation). So the result on screen
// is always of the inputs on screen: there is no moment for a stale one to be shown,
// which is why this is not debounced. A plan takes milliseconds at the depths and
// times the screen allows (docs/tasks/15-dive-planner.md has the measurements).
import { useMemo } from 'react';

import { askPlan } from '@/lib/calculators';
import type { DiveSummary, PlanInput, PlanResult } from '@/models';
import {
  draftProblem,
  planFailure,
  planHasResult,
  planInput,
  planTankFrom,
  type PlanDraft,
} from '@/models/planner';
import { useDives } from '@/queries/logbook';
import {
  useDefaultCylinder,
  useGradientFactors,
  usePlannerSettings,
  useUnits,
} from '@/queries/settings';

import { resetPlanDraft, updatePlanDraft, usePlanDraft } from './planner-store';

export type PlanOutcome =
  /** The draft cannot be asked for yet, and this says why in the diver's terms. */
  | { kind: 'problem'; message: string }
  /** Asked for, and the core has an answer that is only an explanation. */
  | { kind: 'failed'; message: string; result: PlanResult }
  /** Something went wrong below the planner, which is a bug to report. */
  | { kind: 'error'; message: string }
  | { kind: 'planned'; result: PlanResult };

const NO_DIVES: readonly DiveSummary[] = [];

export function usePlanner() {
  const units = useUnits();
  const { planner, setPlanner, restorePlanner } = usePlannerSettings();
  const gf = useGradientFactors();
  const dives = useDives().data ?? NO_DIVES;
  // The plan's cylinders start from the default cylinder in Settings, if any.
  const defaultCylinder = useDefaultCylinder();
  const defaultTank = useMemo(() => planTankFrom(defaultCylinder), [defaultCylinder]);
  const draft = usePlanDraft(units, dives, defaultTank);

  const input: PlanInput = useMemo(
    () => planInput(draft, planner, units, gf),
    [draft, planner, units, gf],
  );

  const outcome: PlanOutcome = useMemo(() => {
    const problem = draftProblem(draft, planner, units);
    if (problem !== null) {
      return { kind: 'problem', message: problem };
    }
    const { value: result, error } = askPlan(input);
    if (error !== null) {
      return { kind: 'error', message: error };
    }
    return planHasResult(result)
      ? { kind: 'planned', result }
      : { kind: 'failed', message: planFailure(result), result };
    // The dives are not read here, but the core reads them: a dive added or removed
    // in the logbook changes the tissues this plan starts from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, planner, units, input, dives]);

  return {
    draft,
    units,
    planner,
    gf,
    input,
    outcome,
    dives,
    setDraft: updatePlanDraft as (change: (current: PlanDraft) => PlanDraft) => void,
    resetDraft: () => resetPlanDraft(units, dives, defaultTank),
    defaultTank,
    setPlanner,
    restorePlanner,
  };
}
