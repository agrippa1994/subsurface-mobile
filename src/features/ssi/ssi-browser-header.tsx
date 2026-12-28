// AI-generated (Claude)
// The header of the SSI site browser, the same in the Sites tab and in the picker.
import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { HeaderActions, HeaderBack, HeaderCancel } from '@/components/header-action';
import type { HeaderMenuGroup } from '@/components/header-menu';
import { t } from '@/i18n';

export type SsiBrowserView = 'map' | 'list';
export type SsiSiteSort = 'name' | 'nearest' | 'recent';

export function SsiBrowserHeader({
  title,
  view,
  sort,
  onViewChange,
  onSortChange,
  onSearch,
  onLocate,
  locating,
  onBack,
  onClose,
  onMySites,
}: {
  title: string;
  view: SsiBrowserView;
  sort: SsiSiteSort;
  onViewChange: (view: SsiBrowserView) => void;
  onSortChange: (sort: SsiSiteSort) => void;
  onSearch: (text: string) => void;
  onLocate: () => void;
  locating: boolean;
  /** From the sites of one spot, back to all of them. */
  onBack?: () => void;
  onClose?: () => void;
  onMySites?: () => void;
}) {
  const map = view === 'map';
  const sortItem = (label: string, by: SsiSiteSort) => ({
    label,
    selected: sort === by,
    onPress: () => onSortChange(by),
  });
  // One question per group: which sites, and in what order. Order only means something for
  // a list, so the map does not offer it. Finding the user is the location button's job
  // rather than a menu entry.
  const menu: HeaderMenuGroup[] = [];
  if (onMySites) {
    menu.push({
      title: t('ssiBrowser.show'),
      items: [
        { label: t('sitesScreen.mySites'), onPress: onMySites },
        { label: t('sitesScreen.ssiSites'), selected: true, onPress: () => undefined },
      ],
    });
  }
  if (!map) {
    menu.push({
      title: t('ssiBrowser.sortBy'),
      items: [
        sortItem(t('common.name'), 'name'),
        sortItem(t('ssiBrowser.nearest'), 'nearest'),
        sortItem(t('ssiBrowser.recentlyUsed'), 'recent'),
      ],
    });
  }
  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerLargeTitle: false,
          // Bar items float over the map on iOS 26; Android's header is opaque.
          headerTransparent: Platform.OS === 'ios' && map,
          headerSearchBarOptions: {
            placeholder: t('ssiBrowser.search'),
            hideWhenScrolling: false,
            hideNavigationBar: false,
            placement: 'stacked',
            onChangeText: (event) => onSearch(event.nativeEvent.text),
            onCancelButtonPress: () => onSearch(''),
          },
        }}
      />
      {onBack ? (
        <HeaderBack label={t('ssiBrowser.backToSites')} onPress={onBack} />
      ) : onClose ? (
        <HeaderCancel onPress={onClose} />
      ) : null}
      <HeaderActions
        actions={[
          {
            label: map ? t('ssiBrowser.showList') : t('ssiBrowser.showMap'),
            icon: map ? 'list.bullet' : 'map',
            onPress: () => onViewChange(map ? 'list' : 'map'),
          },
          {
            label: map ? t('sitesScreen.myLocation') : t('ssiBrowser.sortNearest'),
            icon: locating ? 'location.fill' : 'location',
            onPress: onLocate,
          },
          ...(menu.length > 0
            ? [
                {
                  label: t('sitesScreen.options'),
                  icon: 'line.3.horizontal.decrease' as const,
                  menu,
                },
              ]
            : []),
        ]}
      />
    </>
  );
}
