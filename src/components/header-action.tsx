// AI-generated (Claude)
// The actions a screen puts at the right of its navigation bar, iOS
// variant: a native toolbar item (liquid glass on iOS 26). The Android
// variant is header-action.android.tsx.
import { Stack } from 'expo-router';

import type { SFSymbol } from '@/constants/symbols';
import { t } from '@/i18n';

import { useHistoryItems, type HeaderMenuGroup, type HeaderMenuItem } from './header-menu';

export type HeaderActionProps = {
  /** What the action does; the visible text, or the accessibility label of an icon. */
  label: string;
  /** Draw an icon instead of the label. */
  icon?: SFSymbol;
  /** The confirming action of a form (iOS draws it prominent). */
  done?: boolean;
  disabled?: boolean;
  /** Pressing it offers these instead of calling `onPress`. */
  menu?: readonly HeaderMenuGroup[];
  onPress?: () => void;
};

/** The way out of a sheet, where the back button would be. */
export function HeaderCancel({ onPress }: { onPress: () => void }) {
  return (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button onPress={onPress}>{t('common.cancel')}</Stack.Toolbar.Button>
    </Stack.Toolbar>
  );
}

/** A way back within a screen, which the back button would leave. */
export function HeaderBack({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Stack.Toolbar placement="left">
      <Stack.Toolbar.Button icon="chevron.left" accessibilityLabel={label} onPress={onPress} />
    </Stack.Toolbar>
  );
}

export function HeaderAction({ history, ...props }: HeaderActionProps & { history?: boolean }) {
  return <HeaderActions actions={[props]} history={history} />;
}

// UIKit drops a menu item's own check mark when a tap replaces the open menu, so the
// selection is drawn as the item's icon.
function menuAction({ label, icon, selected, disabled, onPress }: HeaderMenuItem) {
  return (
    <Stack.Toolbar.MenuAction
      key={label}
      icon={selected ? 'checkmark' : icon}
      disabled={disabled}
      onPress={onPress}>
      {label}
    </Stack.Toolbar.MenuAction>
  );
}

/** A lone group is the menu; of several, each is a section of it. */
function menuContent(groups: readonly HeaderMenuGroup[]) {
  return groups.length === 1 && !groups[0].title
    ? groups[0].items.map(menuAction)
    : groups.map((group, index) => (
        <Stack.Toolbar.Menu key={group.title ?? index} inline title={group.title}>
          {group.items.map(menuAction)}
        </Stack.Toolbar.Menu>
      ));
}

/**
 * Several actions in one toolbar: a second Stack.Toolbar would replace the first.
 * `history` adds the undo and redo menu, while there is anything to undo or redo.
 */
export function HeaderActions({
  actions,
  history = false,
}: {
  actions: readonly HeaderActionProps[];
  history?: boolean;
}) {
  const historyItems = useHistoryItems();
  return (
    <Stack.Toolbar placement="right">
      {history && historyItems.length > 0 ? (
        <Stack.Toolbar.Menu icon="arrow.uturn.backward" accessibilityLabel={t('common.undoRedo')}>
          {historyItems.map(menuAction)}
        </Stack.Toolbar.Menu>
      ) : null}
      {actions.map(({ label, icon, done, disabled, menu, onPress }) =>
        menu ? (
          <Stack.Toolbar.Menu key={label} icon={icon} accessibilityLabel={label} disabled={disabled}>
            {menuContent(menu)}
          </Stack.Toolbar.Menu>
        ) : icon ? (
          <Stack.Toolbar.Button
            key={label}
            icon={icon}
            accessibilityLabel={label}
            disabled={disabled}
            onPress={onPress}
          />
        ) : (
          <Stack.Toolbar.Button
            key={label}
            variant={done ? 'done' : undefined}
            disabled={disabled}
            onPress={onPress}>
            {label}
          </Stack.Toolbar.Button>
        ),
      )}
    </Stack.Toolbar>
  );
}
