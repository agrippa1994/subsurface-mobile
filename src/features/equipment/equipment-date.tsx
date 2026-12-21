import { FormField } from '@/components/form';

export function EquipmentDate({
  label,
  value,
  onChange,
}: {
  optional?: boolean;
  label: string;
  value: string;
  onChange: (date: string) => void;
}) {
  return <FormField label={label} placeholder="YYYY-MM-DD" value={value} onChangeText={onChange} />;
}
