// AI-generated (Claude)
// The trip picker's list, iOS variant: a SwiftUI List in the sheet.
import { Button, Host, HStack, Image, List, Section, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  font,
  foregroundStyle,
  lineLimit,
  listStyle,
} from '@expo/ui/swift-ui/modifiers';
import { PlatformColor } from 'react-native';

import { emptyPickerText, tripSubtitle, tripTitle } from '@/models/trips';
import { t } from '@/i18n';
import type { Trip } from '@/models';

export type TripPickerViewProps = {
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
};

const LABEL = PlatformColor('label');
const SECONDARY = { type: 'hierarchical', style: 'secondary' } as const;

export function TripPickerView({
  trips,
  hasCandidates,
  searching,
  canRemove,
  onNewTrip,
  onPickTrip,
  onRemove,
}: TripPickerViewProps) {
  const empty = trips.length === 0 ? emptyPickerText(hasCandidates, searching) : null;
  return (
    <Host style={{ flex: 1 }}>
      <List modifiers={[listStyle('insetGrouped')]}>
        <Section>
          <Button label={t('trips.action.new')} systemImage="plus" onPress={onNewTrip} />
          {canRemove ? (
            <Button
              label={t('trips.action.remove')}
              systemImage="minus.circle"
              role="destructive"
              onPress={onRemove}
            />
          ) : null}
        </Section>
        <Section title={empty ? undefined : t('charts.nearestFirst')}>
          {empty ? (
            <Text modifiers={[foregroundStyle(SECONDARY)]}>{empty}</Text>
          ) : (
            trips.map((trip) => (
              <Button
                key={trip.id}
                onPress={() => onPickTrip(trip)}
                modifiers={[accessibilityLabel(`${tripTitle(trip.location)}, ${tripSubtitle(trip)}`)]}>
                <HStack modifiers={[foregroundStyle(LABEL)]}>
                  <VStack spacing={3} alignment="leading">
                    <Text modifiers={[font({ textStyle: 'body', weight: 'semibold' }), lineLimit(1)]}>
                      {tripTitle(trip.location)}
                    </Text>
                    <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle(SECONDARY), lineLimit(1)]}>
                      {tripSubtitle(trip)}
                    </Text>
                  </VStack>
                  <Spacer />
                  <Image systemName="plus.circle" size={20} color="#007AFF" />
                </HStack>
              </Button>
            ))
          )}
        </Section>
      </List>
    </Host>
  );
}
