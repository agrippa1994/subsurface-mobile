// AI-generated (Claude)
// Tools, Equipment. One route for every equipment screen: it reads which one
// from the params (see `parseDestination`) and hands it the data it needs.

import { Text } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';

import { FormPage } from '@/components/form-page';
import { StatusView } from '@/components/status-view';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/i18n';
import { BulkAssign } from '@/features/equipment/bulk-assign';
import { ConfigurationForm } from '@/features/equipment/configuration-form';
import { parseDestination, type Destination } from '@/features/equipment/destination';
import { useGear, useGearIndex } from '@/queries/equipment';
import { Inventory } from '@/features/equipment/inventory';
import { ItemDetail } from '@/features/equipment/item-detail';
import { ItemForm } from '@/features/equipment/item-form';

import { useDives } from '@/queries/logbook';

function screenTitle(destination: Destination): string {
  switch (destination.kind) {
    case 'create':
      return t('gear.newItem');
    case 'edit':
      return t('gear.editItem');
    case 'service':
      return t('gear.section.service');
    case 'configuration':
      return destination.id ? t('gear.configuration') : t('gear.newConfiguration');
    case 'bulk':
      return t('gear.assign.title');
    default:
      return t('gear.title');
  }
}

export function EquipmentScreen() {
  const destination = parseDestination(useLocalSearchParams<{ mode?: string; id?: string }>());
  const { data: book, error } = useGear();
  const { data: dives } = useDives();
  const index = useGearIndex(dives);
  const theme = useTheme();

  const screen = (() => {
    if (error) return <Text style={{ color: theme.danger }}>{error.message}</Text>;
    if (!book || !dives) return <StatusView kind="loading" title={t('gear.title')} />;
    const item = 'id' in destination ? book.items.find((i) => i.id === destination.id) : undefined;
    const unavailable = (
      <Text style={{ color: theme.textSecondary, fontSize: 16 }}>{t('gear.unavailable')}</Text>
    );
    switch (destination.kind) {
      case 'inventory':
        return <Inventory book={book} index={index} />;
      case 'detail':
        return item ? <ItemDetail item={item} index={index} /> : unavailable;
      case 'create':
        return <ItemForm book={book} mode="create" />;
      case 'edit':
      case 'service':
        return item ? (
          <ItemForm key={item.id} book={book} item={item} mode={destination.kind} />
        ) : (
          unavailable
        );
      case 'configuration': {
        if (!destination.id) return <ConfigurationForm book={book} />;
        const configuration = book.configurations.find((c) => c.id === destination.id);
        return configuration ? (
          <ConfigurationForm book={book} configuration={configuration} />
        ) : (
          unavailable
        );
      }
      case 'bulk':
        return <BulkAssign book={book} dives={dives} />;
      case 'invalid':
        return unavailable;
    }
  })();

  return (
    <>
      <Stack.Screen
        options={{
          title: screenTitle(destination),
          headerLargeTitle: false,
          headerTransparent: false,
        }}
      />
      {destination.kind === 'bulk' && book && dives ? screen : <FormPage>{screen}</FormPage>}
    </>
  );
}
