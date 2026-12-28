// AI-generated (Claude)
import { useState } from 'react';
import { DatePickerDialog } from '@expo/ui/jetpack-compose';
import { Host } from '@/components/material/host';
import { FormButtonRow } from '@/components/form';
import { t } from '@/i18n';
import { isoDay, isoUtcDay } from '@/models/date-format';
import { dateLabel } from './ui';

export function EquipmentDate({
  optional = false,
  label,
  value,
  onChange,
}: {
  optional?: boolean;
  label: string;
  value: string;
  onChange: (date: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <FormButtonRow
        label={label}
        value={dateLabel(value) ?? t('gear.chooseDate')}
        onPress={() => setOpen(true)}
      />
      {optional && value ? (
        <FormButtonRow label={t('gear.clearDate')} onPress={() => onChange('')} />
      ) : null}
      {open ? (
        <Host matchContents>
          <DatePickerDialog
            initialDate={new Date(value || isoDay()).toISOString()}
            onDismissRequest={() => setOpen(false)}
            onDateSelected={(date) => {
              setOpen(false);
              // The dialog gives midnight UTC of the day chosen, whatever zone the phone is in.
              onChange(isoUtcDay(date.getTime() / 1000));
            }}
          />
        </Host>
      ) : null}
    </>
  );
}
