// AI-generated (Claude)
// The start of a dive on Android: rows opening the date and time dialogs.
import { Column } from '@expo/ui/jetpack-compose';

import { Host } from '@/components/material/host';
import { WhenRow } from '@/components/native-rows';
import { t } from '@/i18n';

import type { WhenFieldProps } from './when-field';

export function WhenField({ value, onChange }: WhenFieldProps) {
  return (
    // The list items bring their own margin; the form's has already been given.
    <Host matchContents={{ vertical: true }} style={{ marginHorizontal: -16 }}>
      <Column>
        <WhenRow
          label={t('diveForm.dateAndTime')}
          dateLabel={t('common.date')}
          timeLabel={t('charts.time')}
          value={value}
          onChange={onChange}
        />
      </Column>
    </Host>
  );
}
