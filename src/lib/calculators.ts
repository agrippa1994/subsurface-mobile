// AI-generated (Claude)
// The core's calculators, for the screens of the Tools tab. They answer at once, on every
// change, so there is no button to forget and no answer on screen for other inputs. One that
// refuses its input says why, in the answer.

import {
  gasInfo,
  nitroxPlan,
  planDive,
  plannerOptions,
  plannerSurface,
} from '../../modules/ssrf-core/src';
import type { GasInfoInput, NitroxPlanInput, PlanInput, PlanTank } from '@/models';
import { describeError } from '@/models/errors';

type Answer<T> = { value: T; error: null } | { value: null; error: string };

function answer<T>(ask: () => T): Answer<T> {
  try {
    return { value: ask(), error: null };
  } catch (error) {
    return { value: null, error: describeError(error).message };
  }
}

export const askGasInfo = (input: GasInfoInput) => answer(() => gasInfo(input));
export const askNitroxPlan = (input: NitroxPlanInput) => answer(() => nitroxPlan(input));
/** Reads the logbook too: the dives before a plan load its tissues. */
export const askPlan = (input: PlanInput) => answer(() => planDive(input));

export const altitudeAt = (surfacePressureMbar: number) =>
  plannerSurface({ surfacePressureMbar }).altitudeMm;
export const surfacePressureAt = (altitudeMm: number) =>
  plannerSurface({ altitudeMm }).surfacePressureMbar;

let tanks: PlanTank[] | null = null;

/** The core's table of cylinder types, which does not change while the app runs. */
export function coreTanks(): PlanTank[] {
  tanks ??= plannerOptions().tanks;
  return tanks;
}
