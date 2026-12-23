// AI-generated (Claude)
// A trip's summary, notes and dives, iOS variant: a SwiftUI List. The Android
// variant is trip-detail-view.android.tsx; both take the same props.
import {
  Button,
  Host,
  LabeledContent,
  List,
  Section,
  SwipeActions,
  Text,
} from '@expo/ui/swift-ui';
import {
  accessibilityLabel,
  foregroundStyle,
  listStyle,
  tint,
} from '@expo/ui/swift-ui/modifiers';

import { DiveRowContent } from '@/components/dive-row-swift';
import { toDiveRow } from '@/models/dive-list';
import { t } from '@/i18n';
import type { DiveSummary, Units } from '@/models';
import type { TripSummaryRow } from '@/models/trips';

export type TripDetailViewProps = {
  summary: TripSummaryRow[];
  summaryFooter?: string;
  location: string;
  notes: string;
  dives: DiveSummary[];
  units: Units;
  onEdit: () => void;
  onSelectDive: (id: number) => void;
  onRemoveDive: (dive: DiveSummary) => void;
  onUngroup: () => void;
};

const SECONDARY = { type: 'hierarchical', style: 'secondary' } as const;

export function TripDetailView({
  summary,
  summaryFooter,
  location,
  notes,
  dives,
  units,
  onEdit,
  onSelectDive,
  onRemoveDive,
  onUngroup,
}: TripDetailViewProps) {
  const text = notes.trim();
  return (
    <Host style={{ flex: 1 }}>
      <List modifiers={[listStyle('insetGrouped')]}>
        <Section
          title={t('tripScreen.summary')}
          footer={summaryFooter ? <Text>{summaryFooter}</Text> : undefined}>
          {location.trim() === '' ? (
            <Button label={t('tripScreen.addLocation')} systemImage="mappin" onPress={onEdit} />
          ) : null}
          {summary.map((row) => (
            <LabeledContent key={row.label} label={row.label}>
              <Text modifiers={[foregroundStyle(SECONDARY)]}>{row.value}</Text>
            </LabeledContent>
          ))}
        </Section>

        <Section title={t('common.notes')}>
          {text !== '' ? (
            <Text>{text}</Text>
          ) : (
            <Button label={t('tripScreen.addNotes')} systemImage="square.and.pencil" onPress={onEdit} />
          )}
        </Section>

        <Section title={t('common.dives')}>
          {dives.map((dive) => {
            const row = toDiveRow(dive, units);
            return (
              <SwipeActions key={row.id}>
                <Button
                  onPress={() => onSelectDive(row.id)}
                  modifiers={[accessibilityLabel(row.accessibilityLabel)]}>
                  <DiveRowContent row={row} />
                </Button>
                <SwipeActions.Actions edge="trailing" allowsFullSwipe={false}>
                  <Button
                    label={t('common.remove')}
                    systemImage="minus.circle"
                    onPress={() => onRemoveDive(dive)}
                    modifiers={[tint('#FF9500')]}
                  />
                </SwipeActions.Actions>
              </SwipeActions>
            );
          })}
        </Section>

        <Section
          footer={<Text>{t('tripScreen.ungroupFooter')}</Text>}>
          <Button label={t('tripScreen.ungroup')} role="destructive" onPress={onUngroup} />
        </Section>
      </List>
    </Host>
  );
}
