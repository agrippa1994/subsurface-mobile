// AI-generated (Claude)
// The trip operations as the screens ask for them: the mutation, the save and the
// feedback, in one place so the list, a dive and a trip behave alike.
//
// None of them asks first. They all undo, with a trip's location and notes coming
// back with it, and the toast says what happened (see src/lib/logbook-history.ts).
import { useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { Alert } from 'react-native';

import { operationFailed, selectionChanged } from '@/lib/haptics';
import { flush } from '@/lib/logbook-persist';
import type { DiveSummary, Trip } from '@/models';
import { describeError, formatErrorLine } from '@/models/errors';
import {
  useAddDivesToTrip,
  useCreateTrip,
  useRemoveDivesFromTrip,
} from '@/queries/logbook-mutations';
import type { TripAction } from '@/models/trips';
import { t } from '@/i18n';

import type { DiveStackPath } from './detail/stack-path';

export type TripActions = {
  /** `onDone` gets the new trip. */
  createTrip: (dives: readonly DiveSummary[], onDone?: (trip: Trip) => void) => void;
  addToTrip: (dives: readonly DiveSummary[], tripId: number, onDone?: () => void) => void;
  /** A trip that loses its last dive ends. */
  removeFromTrip: (dives: readonly DiveSummary[], onDone?: () => void) => void;
};

/** Saved straight away: the screen behind may be closed the moment this returns. */
async function apply<T>(work: () => Promise<T>, onDone?: (result: T) => void): Promise<void> {
  try {
    const result = await work();
    await flush();
    selectionChanged();
    onDone?.(result);
  } catch (error) {
    operationFailed();
    Alert.alert(t('alerts.tripFailed'), formatErrorLine(describeError(error)));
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

/** Does what one of `tripActionsFor`'s actions says, opening trips in the given stack. */
export function useRunTripAction(
  stackPath: DiveStackPath,
): (dive: DiveSummary, action: TripAction) => void {
  const router = useRouter();
  const { createTrip, addToTrip, removeFromTrip } = useTripActions();

  return useCallback(
    (dive, action) => {
      switch (action.kind) {
        case 'open':
          router.push(`${stackPath}/trip/${action.tripId}`);
          break;
        case 'pick':
          router.push(`${stackPath}/trip/pick?diveIds=${dive.id}`);
          break;
        case 'add':
          addToTrip([dive], action.tripId);
          break;
        case 'new':
          createTrip([dive], (trip) => router.push(`${stackPath}/trip/${trip.id}`));
          break;
        case 'remove':
          removeFromTrip([dive]);
          break;
      }
    },
    [addToTrip, createTrip, removeFromTrip, router, stackPath],
  );
}
