// AI-generated (Claude)
// The trip operations as the screens ask for them: the mutation and the feedback, in one
// place so the list, a dive and a trip behave alike.
//
// None of them asks first. They all undo, with a trip's location and notes coming
// back with it, and the toast says what happened (see src/lib/logbook-history.ts).
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { alertFailure } from '@/lib/alerts';
import { selectionChanged } from '@/lib/haptics';
import type { DiveSummary, Trip } from '@/models';
import {
  useAddDivesToTrip,
  useCreateTrip,
  useRemoveDivesFromTrip,
} from '@/queries/logbook-mutations';
import type { TripAction } from '@/models/trips';
import { t } from '@/i18n';

import { useDiveStack } from './dive-stack';

export type TripActions = {
  /** `onDone` gets the new trip. */
  createTrip: (dives: readonly DiveSummary[], onDone?: (trip: Trip) => void) => void;
  addToTrip: (dives: readonly DiveSummary[], tripId: number, onDone?: () => void) => void;
  /** A trip that loses its last dive ends. */
  removeFromTrip: (dives: readonly DiveSummary[], onDone?: () => void) => void;
};

async function apply<T>(work: () => Promise<T>, onDone?: (result: T) => void): Promise<void> {
  try {
    const result = await work();
    selectionChanged();
    onDone?.(result);
  } catch (error) {
    alertFailure(t('alerts.tripFailed'), error);
  }
}

export function useTripActions(): TripActions {
  const create = useCreateTrip();
  const add = useAddDivesToTrip();
  const remove = useRemoveDivesFromTrip();

  return useMemo(() => {
    const ids = (dives: readonly DiveSummary[]) => dives.map((dive) => dive.id);
    return {
      createTrip: (dives, onDone) =>
        void apply(() => create.mutateAsync({ diveIds: ids(dives) }), onDone),
      addToTrip: (dives, tripId, onDone) =>
        void apply(() => add.mutateAsync({ diveIds: ids(dives), tripId }), () => onDone?.()),
      removeFromTrip: (dives, onDone) =>
        void apply(() => remove.mutateAsync(ids(dives)), () => onDone?.()),
    };
  }, [add, create, remove]);
}

/** Does what one of `tripActionsFor`'s actions says, opening trips in the stack it is in. */
export function useRunTripAction(): (dive: DiveSummary, action: TripAction) => void {
  const { dive: divePath } = useDiveStack();
  const router = useRouter();
  const { createTrip, addToTrip, removeFromTrip } = useTripActions();

  return useCallback(
    (dive, action) => {
      switch (action.kind) {
        case 'open':
          router.push(`${divePath}/trip/${action.tripId}`);
          break;
        case 'pick':
          router.push(`${divePath}/trip/pick?diveIds=${dive.id}`);
          break;
        case 'add':
          addToTrip([dive], action.tripId);
          break;
        case 'new':
          createTrip([dive], (trip) => router.push(`${divePath}/trip/${trip.id}`));
          break;
        case 'remove':
          removeFromTrip([dive]);
          break;
      }
    },
    [addToTrip, createTrip, divePath, removeFromTrip, router],
  );
}
