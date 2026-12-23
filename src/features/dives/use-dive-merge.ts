// AI-generated (Claude)
// Merging dives as the screens ask for it: what a dive offers, the question, the
// mutation and the feedback, in one place so the list and the dive detail behave alike.
//
// Nothing is decided about navigation here: the merge records where the source
// dives went, and a detail screen open on one of them moves on by itself
// (see src/lib/merged-dives.ts).
import { useCallback, useMemo } from 'react';

import { alertFailure, confirm } from '@/lib/alerts';
import { previewMerge } from '@/lib/dive-preview';
import { operationSucceeded } from '@/lib/haptics';
import {
  mergeActionsFor,
  mergeConfirmation,
  mergeNeighbours,
  type MergeAction,
} from '@/models/dive-merge';
import { useDives, useMergePairs, useTrips } from '@/queries/logbook';
import { useMergeDives } from '@/queries/logbook-mutations';
import { useUnits } from '@/queries/settings';
import { t } from '@/i18n';

export type DiveMerge = {
  actionsFor: (diveId: number) => MergeAction[];
  /** Says what the merge will do, and does it if the user agrees. */
  confirmMerge: (diveId: number, action: MergeAction) => void;
};

export function useDiveMerge(): DiveMerge {
  const { data: dives = [] } = useDives();
  const { data: pairs = [] } = useMergePairs();
  const { data: trips = [] } = useTrips();
  const units = useUnits();
  const merge = useMergeDives();

  const divesById = useMemo(() => new Map(dives.map((dive) => [dive.id, dive])), [dives]);
  const neighbours = useMemo(() => mergeNeighbours(pairs), [pairs]);

  const actionsFor = useCallback(
    (diveId: number) => mergeActionsFor(diveId, neighbours, divesById),
    [neighbours, divesById],
  );

  const confirmMerge = useCallback(
    (diveId: number, action: MergeAction) => {
      const first = divesById.get(diveId);
      const second = divesById.get(action.otherId);
      if (!first || !second) {
        return;
      }
      const ids = [first.id, second.id];
      let question;
      try {
        question = mergeConfirmation([first, second], previewMerge(ids), trips, units);
      } catch (error) {
        alertFailure(t('alerts.mergeFailed'), error);
        return;
      }
      // Asked for what it says, not as a warning: a merge undoes, but what it does to
      // the numbers, the sites and the trips shows nowhere else before it happens.
      confirm({
        title: question.title,
        message: question.message,
        action: question.confirmLabel,
        quiet: true,
        onConfirm: () =>
          merge.mutate(ids, {
            onSuccess: () => operationSucceeded(),
            onError: (error) => alertFailure(t('alerts.mergeFailed'), error),
          }),
      });
    },
    [divesById, merge, trips, units],
  );

  return useMemo(() => ({ actionsFor, confirmMerge }), [actionsFor, confirmMerge]);
}
