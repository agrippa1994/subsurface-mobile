// AI-generated (Claude)
import { useState } from 'react';
import { View, Text, Modal, Platform, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '@/components/action-button';
import type { EquipmentBook } from '@/lib/equipment-book';
import { compose, propose, type Line } from '@/models/packing';
import { useTheme } from '@/hooks/use-theme';
import { Field, Label, Row, styles, TextLink, tr } from './ui';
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
        <View style={[styles.line, styles.spread]}>
          <Label style={[styles.fill, { fontWeight: '700', fontSize: 21 }]}>{tr(picker)}</Label>
          <TextLink label={t('common.cancel')} onPress={close} />
        </View>
        <Field name="search" value={search} onChangeText={setSearch} />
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
          ListEmptyComponent={<Label small>{tr('noResults')}</Label>}
          renderItem={({ item: i }) => (
            <Row
              label={i.name + (i.serial ? ' · ' + i.serial : '')}
              detail={(i.lines ?? i.itemIds)?.length.toString()}
              checked={selected.includes(i.id)}
              onPress={() =>
                setSelected((ids) =>
                  ids.includes(i.id) ? ids.filter((x) => x !== i.id) : [...ids, i.id],
                )
              }
            />
          )}
        />
        {!!selected.length && (
          <Label small>
            {tr('preview')} · {lines.length} → {combined.lines.length}
          </Label>
        )}
        {combined.conflict ? (
          <Text style={{ color: theme.danger }}>
            {tr('conflict')} {combined.conflict}
          </Text>
        ) : (
          !!selected.length && (
            <ActionButton primary label={tr('apply')} onPress={() => apply(combined.lines)} />
          )
        )}
      </SafeAreaView>
    </Modal>
  );
}
