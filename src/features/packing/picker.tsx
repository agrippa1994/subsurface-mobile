import { useState } from 'react';
import { View, Text, Modal, Platform, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GearAction } from '@/features/equipment/action';
import type { EquipmentBook } from '@/lib/logbook-file';
import { compose, propose, type Line } from '@/models/packing';
import { tr, usePackingUi } from './ui';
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
  const { theme, horizontal, textStyle, link, field, small, row } = usePackingUi(true);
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
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={() => close()}
    >
      <SafeAreaView
        edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']}
        style={{ backgroundColor: theme.background, flex: 1, padding: 16, gap: 12 }}
      >
        <View style={{ ...horizontal, justifyContent: 'space-between' }}>
          <Text style={{ ...textStyle, fontWeight: '700', fontSize: 21, flex: 1 }}>
            {tr(picker)}
          </Text>
          {link(tr('cancel'), () => close())}
        </View>
        {field('search', search, setSearch)}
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
          contentContainerStyle={{ gap: 8 }}
          ListEmptyComponent={<Text style={small}>{tr('noResults')}</Text>}
          renderItem={({ item: i }) =>
            row(
              i.name + (i.serial ? ' · ' + i.serial : ''),
              () =>
                setSelected((ids) =>
                  ids.includes(i.id) ? ids.filter((x) => x !== i.id) : [...ids, i.id],
                ),
              selected.includes(i.id),
              i.lines || i.itemIds ? String((i.lines ?? i.itemIds)?.length) : undefined,
            )
          }
        />
        {!!selected.length && (
          <Text style={small}>
            {tr('preview')} · {lines.length} → {combined.lines.length}
          </Text>
        )}
        {combined.conflict ? (
          <Text style={{ color: theme.danger }}>
            {tr('conflict')} {combined.conflict}
          </Text>
        ) : (
          !!selected.length && (
            <GearAction primary label={tr('apply')} onPress={() => apply(combined.lines)} />
          )
        )}
      </SafeAreaView>
    </Modal>
  );
}
