// AI-generated (Claude)
import { DatePicker, Host, Toggle, VStack } from '@expo/ui/swift-ui';
import { datePickerStyle } from '@expo/ui/swift-ui/modifiers';
import { t } from '@/i18n';
import { localDay } from '@/models/equipment';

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
  return (
    <Host matchContents={{ vertical: true }} style={{ minHeight: 44 }}>
      <VStack spacing={12}>
        {optional && (
          <Toggle
            label={label}
            isOn={!!value}
            onIsOnChange={(enabled) => onChange(enabled ? localDay() : '')}
          />
        )}
        {value ? (
          <DatePicker
            title={optional ? t('common.date') : label}
            selection={new Date(value + 'T12:00:00')}
            displayedComponents={['date']}
            modifiers={[datePickerStyle('compact')]}
            onDateChange={(date) => onChange(localDay(date))}
          />
        ) : null}
      </VStack>
    </Host>
  );
}
