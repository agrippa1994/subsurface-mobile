// AI-generated (Claude)
// The trip picker's list: a new trip, out of the one the dives are in, or any there is.
import { t } from '@/i18n';
import type { Trip } from '@/models';
import { tripTitle } from '@/models/dive-list';
import { emptyPickerText, tripSubtitle } from '@/models/trips';

import { ActionRow, NativeForm, NoteRow, Section } from './native-rows';

export function TripPickerView({
  trips,
  hasCandidates,
  searching,
  canRemove,
  onNewTrip,
  onPickTrip,
  onRemove,
}: {
  /** What is on offer, nearest first, after any search. */
  trips: Trip[];
  /** Whether there are trips at all, before the search. */
  hasCandidates: boolean;
  searching: boolean;
  /** Whether any of the dives is in a trip it could leave. */
  canRemove: boolean;
  onNewTrip: () => void;
  onPickTrip: (trip: Trip) => void;
  onRemove: () => void;
}) {
  const empty = trips.length === 0;
  return (
    <NativeForm>
      <Section>
        <ActionRow label={t('trips.action.new')} icon="plus" onPress={onNewTrip} />
        {canRemove ? (
          <ActionRow
            label={t('trips.action.remove')}
            icon="minus.circle"
            destructive
            onPress={onRemove}
          />
        ) : null}
      </Section>
      <Section title={empty ? undefined : t('charts.nearestFirst')}>
        {empty ? (
          <NoteRow tone="secondary" text={emptyPickerText(hasCandidates, searching)} />
        ) : (
          trips.map((trip) => (
            <ActionRow
              key={trip.id}
              label={tripTitle(trip.location)}
              detail={tripSubtitle(trip)}
              trailingIcon="plus.circle"
              prominent
              onPress={() => onPickTrip(trip)}
            />
          ))
        )}
      </Section>
    </NativeForm>
  );
}
