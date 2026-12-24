// AI-generated (Claude)
// A trip's summary, notes and dives on Android, in Compose. A long press on a dive
// offers its removal in a bottom sheet.
import { Host } from '@/components/material/host';
import { Box, LazyColumn, useMaterialColors } from '@expo/ui/jetpack-compose';
import { fillMaxSize } from '@expo/ui/jetpack-compose/modifiers';
import { useState } from 'react';

import { M3ActionSheet } from '@/components/material/action-sheet';
import { M3DiveRow } from '@/components/material/dive-row';
import { ActionRow, NoteRow, Section, ValueRow } from '@/components/native-rows';
import type { DiveSummary } from '@/models';
import { diveRowTitle, toDiveRow } from '@/models/dive-list';

import type { TripDetailViewProps } from './trip-detail-view';
import { t } from '@/i18n';

export type { TripDetailViewProps };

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
  const palette = useMaterialColors();
  const [pressed, setPressed] = useState<DiveSummary | null>(null);
  const text = notes.trim();
  return (
    <Host style={{ flex: 1, backgroundColor: palette.surface }}>
      <Box modifiers={[fillMaxSize()]}>
        <LazyColumn modifiers={[fillMaxSize()]} contentPadding={{ bottom: 24 }}>
          <Section title={t('tripScreen.summary')} footer={summaryFooter}>
            {location.trim() === '' ? <ActionRow label={t('tripScreen.addLocation')} onPress={onEdit} /> : null}
            {summary.map((row) => (
              <ValueRow key={row.label} label={row.label} value={row.value} />
            ))}
          </Section>
          <Section title={t('common.notes')}>
            {text !== '' ? <NoteRow text={text} /> : <ActionRow label={t('tripScreen.addNotes')} onPress={onEdit} />}
          </Section>
          <Section title={t('common.dives')}>
            {dives.map((dive) => (
              <M3DiveRow
                key={dive.id}
                row={toDiveRow(dive, units)}
                onPress={() => onSelectDive(dive.id)}
                onLongPress={() => setPressed(dive)}
              />
            ))}
          </Section>
          <Section footer={t('tripScreen.ungroupFooter')}>
            <ActionRow label={t('tripScreen.ungroup')} destructive onPress={onUngroup} />
          </Section>
        </LazyColumn>
        {pressed ? (
          <M3ActionSheet
            title={diveRowTitle(pressed)}
            actions={[
              {
                label: t('trips.action.remove'),
                icon: 'minus.circle',
                onPress: () => onRemoveDive(pressed),
              },
            ]}
            onDismiss={() => setPressed(null)}
          />
        ) : null}
      </Box>
    </Host>
  );
}
