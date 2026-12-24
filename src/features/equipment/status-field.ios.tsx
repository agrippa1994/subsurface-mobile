// AI-generated (Claude)
import { Host, HStack, Picker, Spacer, Text } from '@expo/ui/swift-ui';
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import { t } from '@/i18n';
import type { Status } from '@/models/inventory';

export function StatusField({
  value,
  options,
  onChange,
}: {
  value: Status;
  options: { value: Status; label: string }[];
  onChange: (status: Status) => void;
}) {
  return (
    <Host matchContents={{ vertical: true }} style={{ minHeight: 44 }}>
      <HStack>
        <Text>{t('gear.statusLabel')}</Text>
        <Spacer />
        <Picker
          label={t('gear.statusLabel')}
          selection={value}
          onSelectionChange={onChange}
          modifiers={[pickerStyle('menu')]}
        >
          {options.map((option) => (
            <Text key={option.value} modifiers={[tag(option.value)]}>
              {option.label}
            </Text>
          ))}
        </Picker>
      </HStack>
    </Host>
  );
}
