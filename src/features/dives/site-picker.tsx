// AI-generated (Claude)
// Picks the dive site of a dive, and creates one on the spot when the log has
// no matching site yet.
//
// Creating a site here goes through the same mutation as the site editor, so the
// new site is on disk before the dive points at it.

import { useState } from 'react';
import { FlatList, Text } from 'react-native';

import { CheckRow } from '@/components/check-row';
import { SearchField } from '@/components/search-field';
import { Sheet } from '@/components/sheet';
import { useTheme } from '@/hooks/use-theme';
import { errorText } from '@/models/errors';
import { searchSites, sortSitesByName, toSiteRow } from '@/models/site-list';
import { useSites } from '@/queries/logbook';
import { useSaveSite } from '@/queries/logbook-mutations';
import { t } from '@/i18n';

export function SitePicker({
  visible,
  selectedUuid,
  onSelect,
  onClose,
}: {
  visible: boolean;
  selectedUuid: number;
  /** Called with 0 when the dive should have no site. */
  onSelect: (uuid: number) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { data: sites = [] } = useSites();
  const saveSite = useSaveSite();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const name = query.trim();
  const canCreate =
    name !== '' &&
    !sites.some((site) => site.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase());

  const create = async () => {
    try {
      const uuid = await saveSite.mutateAsync({ name });
      setQuery('');
      onSelect(uuid);
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  return (
    <Sheet
      visible={visible}
      title={t('common.diveSite')}
      right={{ label: t('common.done'), onPress: onClose }}
      onClose={onClose}
    >
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t('diveForm.searchSite')}
        // What is typed may become the name of a site.
        autoCapitalize="words"
      />
      {error ? <Text style={{ color: theme.danger, fontSize: 15 }}>{error}</Text> : null}
      <FlatList
        data={searchSites(sortSitesByName(sites), query).map(toSiteRow)}
        keyExtractor={(row) => String(row.uuid)}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <>
            {canCreate ? (
              <CheckRow
                single
                title={t('diveForm.createSite', { name })}
                titleStyle={{ color: theme.accent }}
                detail={t('diveForm.newSiteDetail')}
                checked={false}
                onPress={create}
              />
            ) : null}
            <CheckRow
              single
              title={t('common.noDiveSite')}
              detail={t('diveForm.noSiteDetail')}
              checked={selectedUuid === 0}
              onPress={() => onSelect(0)}
            />
          </>
        }
        renderItem={({ item }) => (
          <CheckRow
            single
            title={item.title}
            detail={`${item.subtitle} - ${item.countText}`}
            checked={item.uuid === selectedUuid}
            onPress={() => onSelect(item.uuid)}
          />
        )}
      />
    </Sheet>
  );
}
