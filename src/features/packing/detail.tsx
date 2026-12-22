import { useState } from 'react';
import { View, Text, Alert, FlatList, Switch } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { HeaderAction } from '@/components/header-action';
import { GearAction } from '@/features/equipment/action';
import { queryKeys } from '@/lib/query-keys';
import { showError } from '@/features/equipment/ui';
import { savePacking, type EquipmentBook } from '@/lib/logbook-file';
import { applyPacking, type Packing } from '@/models/packing';
import { progressQueue } from './progress';
import { tr, usePackingUi } from './ui';
export function Detail({ book, list }: { book: EquipmentBook; list: Packing }) {
  const { theme, open, title, gap, horizontal, link, meter, small, textStyle, row } =
    usePackingUi();
  const client = useQueryClient(),
    router = useRouter();
  const [hide, setHide] = useState(false);
  const [pending, display] = useState<Packing[]>();
  const [enqueue] = useState(() =>
    progressQueue(
      savePacking,
      (updated) => client.setQueryData(queryKeys.equipment(), updated),
      display,
      (error, retry, discard) => {
        Alert.alert(tr('saveFailed'), String(error), [
          { text: tr('retry'), onPress: retry },
          {
            text: tr('abandon'),
            style: 'destructive',
            onPress: () => {
              discard();
              void client.invalidateQueries({ queryKey: queryKeys.equipment() });
            },
          },
        ]);
      },
    ),
  );
  const { id } = list;
  const current = pending?.find((l) => l.id === id) ?? list;
  const lines = current.lines;
  const packed = lines.filter((l) => l.packed).length;
  async function removeList() {
    try {
      await savePacking(book, applyPacking(book.packing, { kind: 'delete', id }));
      router.back();
      void client.invalidateQueries({ queryKey: queryKeys.equipment() });
    } catch (error) {
      showError(error);
    }
  }
  const confirm = (remove: boolean) =>
    Alert.alert(tr(remove ? 'discard' : 'confirm'), undefined, [
      { text: tr('cancel'), style: 'cancel' },
      {
        text: tr(remove ? 'delete' : 'reset'),
        style: 'destructive',
        onPress: () => (remove ? removeList() : enqueue(book, { kind: 'reset', id })),
      },
    ]);
  const header = (
    <View collapsable={false} style={gap}>
      {current.template ? (
        <>
          <GearAction primary label={tr('start')} onPress={() => open('trip', id)} />
          {title(tr('items') + ' · ' + lines.length)}
        </>
      ) : (
        <>
          <View style={{ ...horizontal, justifyContent: 'space-between' }}>
            <Text style={{ ...textStyle, fontWeight: '600' }}>
              {packed} / {lines.length} {tr('packed')}
            </Text>
            {link(tr('append'), () => {
              if (!pending) open('edit', id);
            })}
          </View>
          {meter(current)}
          <View style={{ ...horizontal, minHeight: 48 }}>
            <Text style={{ ...textStyle, flex: 1 }}>{tr('hide')}</Text>
            <Switch accessibilityLabel={tr('hide')} value={hide} onValueChange={setHide} />
          </View>
          {!!lines.length && packed === lines.length && (
            <Text
              accessibilityLiveRegion="polite"
              style={{ ...textStyle, color: theme.action, fontWeight: '600' }}
            >
              {tr('complete')}
            </Text>
          )}
        </>
      )}
      {!lines.length && <Text style={small}>{tr('empty')}</Text>}
    </View>
  );
  const data = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => !hide || !line.packed);

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }} collapsable={false}>
      <Stack.Screen options={{ title: current.name }} />
      <HeaderAction
        disabled={!!pending}
        icon="ellipsis"
        label={tr('more')}
        items={[
          { label: tr('edit'), onPress: () => open('edit', id) },
          { label: tr('duplicate'), onPress: () => open('duplicate', id) },
          ...(!current.template ? [{ label: tr('reset'), onPress: () => confirm(false) }] : []),
          { label: tr('delete'), onPress: () => confirm(true) },
        ]}
      />
      {!current.template && (
        <View style={{ paddingHorizontal: 16, paddingTop: 6, backgroundColor: theme.background }}>
          {header}
        </View>
      )}
      <FlatList
        removeClippedSubviews={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 8 }}
        data={data}
        keyExtractor={(v) => String(v.index)}
        ListHeaderComponent={!current.template ? undefined : header}
        renderItem={({ item: { line, index }, index: position }) => (
          <View collapsable={false} style={gap}>
            {!!line.section &&
              line.section !== data[position - 1]?.line.section &&
              title(line.section)}

            {current.template ? (
              <Text style={{ ...textStyle, padding: 10 }}>{line.label}</Text>
            ) : (
              row(line.label, () => enqueue(book, { kind: 'toggle', id, index }), line.packed)
            )}
          </View>
        )}
      />
    </View>
  );
}
