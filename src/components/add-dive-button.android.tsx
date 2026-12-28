// AI-generated (Claude)
// The primary action of the dive list on Android: a floating action button over the
// end of the list, offering the ways a dive gets into the log.
import { Host } from '@/components/material/host';
import { DropdownMenu, FloatingActionButton } from '@expo/ui/jetpack-compose';
import { StyleSheet, View } from 'react-native';

import type { HeaderMenuItem } from '@/components/header-menu';
import { M3Icon } from '@/components/material/icon';
import { M3MenuItems } from '@/components/material/menu-items';
import { useMenuOpen } from '@/components/material/use-menu-open';
import { t } from '@/i18n';

export const ADD_DIVE_IN_HEADER = false;

export function AddDiveButton({ items }: { items: HeaderMenuItem[] }) {
  const [open, setOpen] = useMenuOpen();
  return (
    <View style={styles.place} pointerEvents="box-none">
      <Host matchContents>
        <DropdownMenu expanded={open} onDismissRequest={() => setOpen(false)}>
          <DropdownMenu.Trigger>
            <FloatingActionButton onClick={() => setOpen(true)}>
              <FloatingActionButton.Icon>
                <M3Icon name="add" label={t('diveList.addDive')} />
              </FloatingActionButton.Icon>
            </FloatingActionButton>
          </DropdownMenu.Trigger>
          <M3MenuItems groups={[{ items }]} onChosen={() => setOpen(false)} />
        </DropdownMenu>
      </Host>
    </View>
  );
}

const styles = StyleSheet.create({
  place: {
    position: 'absolute',
    right: 16,
    bottom: 16,
  },
});
