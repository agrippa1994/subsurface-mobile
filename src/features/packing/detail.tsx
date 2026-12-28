// AI-generated (Claude)
import { useState } from 'react';
import { View, Alert, FlatList, Switch } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { ActionButton } from '@/components/action-button';
import { CheckRow } from '@/components/check-row';
import { HeaderAction } from '@/components/header-action';
import { TextButton } from '@/components/text-button';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { alertFailure, confirm } from '@/lib/alerts';
import type { EquipmentBook } from '@/lib/equipment-book';
import { applyPacking, type Packing } from '@/models/packing';
import { progressQueue } from './progress';
import { useRereadGear, useSavePacking } from '@/queries/equipment';
import { Label, Meter, styles, Title, tr, useOpenPacking } from './ui';
export function Detail({ book, list }: { book: EquipmentBook; list: Packing }) {
  const theme = useTheme();
  const open = useOpenPacking();
  const router = useRouter();
  const reread = useRereadGear();
  const { mutateAsync: save } = useSavePacking();
  const [hide, setHide] = useState(false);
  const [pending, display] = useState<Packing[]>();
  const [enqueue] = useState(() =>
    progressQueue(
      (base: EquipmentBook, packing) => save({ base, packing }),
      display,
      (error, retry, discard) => {
        Alert.alert(tr('saveFailed'), String(error), [
          { text: tr('retry'), onPress: retry },
          {
            text: t('common.discard'),
            style: 'destructive',
            onPress: () => {
              discard();
              reread();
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
      await save({ base: book, packing: applyPacking(book.packing, { kind: 'delete', id }) });
      router.back();
    } catch (error) {
      alertFailure(t('gear.saveFailed'), error);
    }
  }
  const askToReset = () =>
    confirm({
      title: tr('confirm'),
      action: tr('reset'),
      destructive: true,
      onConfirm: () => enqueue(book, { kind: 'reset', id }),
    });
  const askToRemove = () =>
    confirm({
      title: tr('discard'),
      action: t('common.delete'),
      destructive: true,
      onConfirm: () => void removeList(),
    });
  const header = (
    <View collapsable={false} style={styles.stack}>
      {current.template ? (
        <>
          <ActionButton primary label={tr('start')} onPress={() => open('trip', id)} />
          <Title>{tr('items') + ' · ' + lines.length}</Title>
        </>
      ) : (
        <>
          <View style={[styles.line, styles.spread]}>
            <Label style={styles.strong}>
              {packed} / {lines.length} {tr('packed')}
            </Label>
            <TextButton
              label={tr('append')}
              onPress={() => {
                if (!pending) open('edit', id);
              }}
            />
          </View>
          <Meter list={current} />
          <View style={[styles.line, { minHeight: 48 }]}>
            <Label style={styles.fill}>{tr('hide')}</Label>
            <Switch
              accessibilityLabel={tr('hide')}
              value={hide}
              onValueChange={setHide}
              // React Native puts a switch at the top of its row.
              style={{ alignSelf: 'center' }}
            />
          </View>
          {!!lines.length && packed === lines.length && (
            <Label
              accessibilityLiveRegion="polite"
              style={[styles.strong, { color: theme.action }]}
            >
              {tr('complete')}
            </Label>
          )}
        </>
      )}
      {!lines.length && <Label small>{tr('empty')}</Label>}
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
        menu={[
          {
            items: [
              { label: t('common.edit'), onPress: () => open('edit', id) },
              { label: tr('duplicate'), onPress: () => open('duplicate', id) },
              ...(!current.template ? [{ label: tr('reset'), onPress: askToReset }] : []),
              { label: t('common.delete'), onPress: askToRemove },
            ],
          },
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
        contentContainerStyle={styles.list}
        data={data}
        keyExtractor={(v) => String(v.index)}
        ListHeaderComponent={!current.template ? undefined : header}
        renderItem={({ item: { line, index }, index: position }) => (
          <View collapsable={false} style={styles.stack}>
            {!!line.section && line.section !== data[position - 1]?.line.section && (
              <Title>{line.section}</Title>
            )}

            {current.template ? (
              <Label style={{ padding: 10 }}>{line.label}</Label>
            ) : (
              <CheckRow
                title={line.label}
                titleStyle={line.packed && [styles.struck, { color: theme.textSecondary }]}
                checked={line.packed}
                style={[styles.row, { backgroundColor: theme.backgroundElement }]}
                onPress={() => enqueue(book, { kind: 'toggle', id, index })}
              />
            )}
          </View>
        )}
      />
    </View>
  );
}
