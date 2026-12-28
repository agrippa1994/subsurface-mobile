// AI-generated (Claude)
// The actions in the Android top app bar, as Compose draws them: icon buttons, a text
// button for the action that finishes a form, and dropdown menus. An action with only
// a label and no icon does not fit that bar, so it goes into the overflow menu.
import { DropdownMenu, IconButton, Row, Text, TextButton } from '@expo/ui/jetpack-compose';
import { Stack } from 'expo-router';

import type { SFSymbol } from '@/constants/symbols';
import { t } from '@/i18n';

import type { HeaderActionProps } from './header-action';
import { useHistoryItems, type HeaderMenuGroup } from './header-menu';
import { Host } from './material/host';
import { M3Icon } from './material/icon';
import { M3MenuItems } from './material/menu-items';
import { useMenuOpen } from './material/use-menu-open';

export type { HeaderActionProps };

function LeftButton({ label, icon, onPress }: { label: string; icon: SFSymbol; onPress: () => void }) {
  return (
    // As the toolbar's own content: it goes away with the component, and leaves nothing in
    // the options of a screen that shows another header next.
    <Stack.Toolbar placement="left" asChild>
      <Host matchContents>
        <IconButton onClick={onPress}>
          <M3Icon symbol={icon} label={label} />
        </IconButton>
      </Host>
    </Stack.Toolbar>
  );
}

/** The way out of a sheet, where the back button would be. */
export function HeaderCancel({ onPress }: { onPress: () => void }) {
  return <LeftButton label={t('common.cancel')} icon="xmark" onPress={onPress} />;
}

/** A way back within a screen, which the back button would leave. */
export function HeaderBack({ label, onPress }: { label: string; onPress: () => void }) {
  return <LeftButton label={label} icon="chevron.left" onPress={onPress} />;
}

export function HeaderAction({ history, ...props }: HeaderActionProps & { history?: boolean }) {
  return <HeaderActions actions={[props]} history={history} />;
}

function ActionMenu({
  label,
  icon = 'ellipsis',
  groups,
  disabled = false,
}: {
  label: string;
  icon?: SFSymbol;
  groups: readonly HeaderMenuGroup[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useMenuOpen();
  return (
    <DropdownMenu expanded={open} onDismissRequest={() => setOpen(false)}>
      <DropdownMenu.Trigger>
        <IconButton enabled={!disabled} onClick={() => setOpen(true)}>
          <M3Icon symbol={icon} label={label} />
        </IconButton>
      </DropdownMenu.Trigger>
      <M3MenuItems groups={groups} onChosen={() => setOpen(false)} />
    </DropdownMenu>
  );
}

function Actions({ actions, history }: { actions: readonly HeaderActionProps[]; history: boolean }) {
  const historyItems = useHistoryItems();
  const overflow = actions.filter((action) => !action.icon && !action.done);
  const shown = actions.filter((action) => action.icon || action.done);
  return (
    <Host matchContents>
      <Row verticalAlignment="center">
        {history && historyItems.length > 0 ? (
          <ActionMenu
            label={t('common.undoRedo')}
            icon="arrow.uturn.backward"
            groups={[{ items: historyItems }]}
          />
        ) : null}
        {shown.map(({ label, icon, disabled = false, menu, onPress }) =>
          menu ? (
            <ActionMenu key={label} label={label} icon={icon} groups={menu} disabled={disabled} />
          ) : icon ? (
            <IconButton key={label} enabled={!disabled} onClick={onPress}>
              <M3Icon symbol={icon} label={label} />
            </IconButton>
          ) : (
            <TextButton key={label} enabled={!disabled} onClick={onPress}>
              <Text>{label}</Text>
            </TextButton>
          ),
        )}
        {overflow.length > 0 ? (
          <ActionMenu
            label={t('common.moreOptions')}
            groups={[
              {
                items: overflow.map(({ label, disabled, onPress }) => ({
                  label,
                  disabled,
                  onPress: onPress ?? (() => undefined),
                })),
              },
            ]}
          />
        ) : null}
      </Row>
    </Host>
  );
}

/** Several actions side by side. `history` adds an undo button while there is any. */
export function HeaderActions({
  actions,
  history = false,
}: {
  actions: readonly HeaderActionProps[];
  history?: boolean;
}) {
  const headerRight = () => <Actions actions={actions} history={history} />;
  return <Stack.Screen options={{ headerRight }} />;
}
