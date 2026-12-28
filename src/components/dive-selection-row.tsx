// AI-generated (Claude)
// What can be done with the dives marked in the list, as a row of text buttons
// under it: on Android, whose toolbar draws no text, and in a tablet's sidebar,
// which has no navigation bar for the iOS menu (dive-selection-bar.tsx) to sit in.
import { StyleSheet, View } from 'react-native';

import { TextButton } from '@/components/text-button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { DiveSummary } from '@/models';
import { t } from '@/i18n';

export type DiveSelectionBarProps = {
  dives: readonly DiveSummary[];
  onNewTrip: () => void;
  onAddToTrip: () => void;
  onRemoveFromTrip: () => void;
};

export function DiveSelectionRow({
  dives,
  onNewTrip,
  onAddToTrip,
  onRemoveFromTrip,
}: DiveSelectionBarProps) {
  const theme = useTheme();
  const none = dives.length === 0;
  return (
    <View style={[styles.bar, { backgroundColor: theme.backgroundElement }]}>
      <TextButton label={t('trips.action.new')} disabled={none} onPress={onNewTrip} />
      <TextButton label={t('trips.action.add')} disabled={none} onPress={onAddToTrip} />
      <TextButton
        label={t('common.remove')}
        disabled={!dives.some((dive) => dive.tripId !== 0)}
        onPress={onRemoveFromTrip}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
});
