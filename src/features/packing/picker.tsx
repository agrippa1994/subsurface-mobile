// AI-generated (Claude)
import { useState } from 'react';
import { FlatList, Text } from 'react-native';
import { CheckRow } from '@/components/check-row';
import { SearchField } from '@/components/search-field';
import { Sheet } from '@/components/sheet';
import type { EquipmentBook } from '@/lib/equipment-book';
import { compose, propose, type Line } from '@/models/packing';
import { useTheme } from '@/hooks/use-theme';
import { Label, tr } from './ui';
import { t } from '@/i18n';
export type Source = 'templates' | 'configs' | 'gear';
export function SourcePicker({
  picker,
  source,
  lines,
  section,
  exclude,
  close,
  apply,
}: {
  picker: Source;
  source: EquipmentBook;
  lines: Line[];
  section: string;
  exclude: string;
  close: () => void;
  apply: (lines: Line[]) => void;
}) {
  const theme = useTheme();
  const templates = source.packing.filter((l) => l.template && l.id !== exclude);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const choices = { templates, configs: source.configurations, gear: source.items };
  const additions = compose(
    source,
    picker === 'templates' ? selected : [],
    picker === 'configs' ? selected : [],
    picker === 'gear' ? selected : [],
  );
  const combined = propose(
    lines,
    additions.map((l) => ({ ...l, section: section.trim() || l.section })),
  );
  return (
    <Sheet
      title={tr(picker)}
      left={{ label: t('common.cancel'), onPress: close }}
      // Not below the list, where the keyboard of the search covers it.
      right={{
        label: tr('apply'),
        disabled: !selected.length || !!combined.conflict,
        onPress: () => apply(combined.lines),
      }}
      onClose={close}
    >
      <SearchField value={search} onChangeText={setSearch} placeholder={tr('search')} />
      {combined.conflict ? (
        <Text style={{ color: theme.danger }}>
          {tr('conflict')} {combined.conflict}
        </Text>
      ) : null}
      <FlatList<{
        id: string;
        name: string;
        serial?: string;
        lines?: Line[];
        itemIds?: string[];
      }>
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        data={choices[picker].filter((i) =>
          i.name.toLowerCase().includes(search.trim().toLowerCase()),
        )}
        keyExtractor={(i) => i.id}
        ListEmptyComponent={<Label small>{tr('noResults')}</Label>}
        renderItem={({ item: i }) => {
          const name = i.name + (i.serial ? ' · ' + i.serial : '');
          const count = (i.lines ?? i.itemIds)?.length.toString();
          return (
            <CheckRow
              title={[name, count].filter(Boolean).join(' · ')}
              accessibilityLabel={[name, count].filter(Boolean).join(', ')}
              checked={selected.includes(i.id)}
              onPress={() =>
                setSelected((ids) =>
                  ids.includes(i.id) ? ids.filter((x) => x !== i.id) : [...ids, i.id],
                )
              }
            />
          );
        }}
      />
      {!!selected.length && (
        <Label small>
          {tr('preview')} · {lines.length} → {combined.lines.length}
        </Label>
      )}
    </Sheet>
  );
}
