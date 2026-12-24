// AI-generated (Claude)
// The start of a dive, iOS variant: the system's compact date and time pickers. The
// form is React Native (see components/form.tsx), so the picker brings its own Host.
import { Host } from '@expo/ui/swift-ui';

import { WhenRow } from '@/components/native-rows';
import { t } from '@/i18n';

export type WhenFieldProps = { value: number; onChange: (when: number) => void };

export function WhenField({ value, onChange }: WhenFieldProps) {
  return (
    <Host matchContents={{ vertical: true }} style={{ minHeight: 34 }}>
      <WhenRow
        label={t('diveForm.dateAndTime')}
        dateLabel={t('common.date')}
        timeLabel={t('charts.time')}
        value={value}
        onChange={onChange}
      />
    </Host>
  );
}
