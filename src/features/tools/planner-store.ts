// AI-generated (Claude)
// The plan being edited. Lives outside React because three screens work on it (the
// plan, the cylinder sheet, the notes), and it should still be there when the diver
// comes back to the tab. It is deliberately not persisted: a plan left over from
// last week is not what opening the planner should show.
import { useSyncExternalStore } from 'react';

import { createSignal } from '@/lib/store';
import type { DiveSummary, Units } from '@/models';
import { defaultPlanDraft, defaultPlanWhen, type PlanDraft, type PlanTankTemplate } from '@/models/planner';
import { nowWhen } from '@/models/wall-clock';

let draft: PlanDraft | null = null;
const changed = createSignal();

function freshDraft(units: Units, dives: readonly DiveSummary[], tank: PlanTankTemplate | null): PlanDraft {
  return defaultPlanDraft(units, defaultPlanWhen(nowWhen(), dives), tank);
}

/** Made the first time a screen asks: the default depends on the units, the log and the default cylinder. */
function currentDraft(units: Units, dives: readonly DiveSummary[], tank: PlanTankTemplate | null): PlanDraft {
  draft ??= freshDraft(units, dives, tank);
  return draft;
}

export function usePlanDraft(
  units: Units,
  dives: readonly DiveSummary[],
  tank: PlanTankTemplate | null,
): PlanDraft {
  return useSyncExternalStore(changed.subscribe, () => currentDraft(units, dives, tank));
}

export function updatePlanDraft(change: (current: PlanDraft) => PlanDraft): void {
  if (draft === null) {
    return;
  }
  draft = change(draft);
  changed.emit();
}

export function resetPlanDraft(units: Units, dives: readonly DiveSummary[], tank: PlanTankTemplate | null): void {
  draft = freshDraft(units, dives, tank);
  changed.emit();
}
