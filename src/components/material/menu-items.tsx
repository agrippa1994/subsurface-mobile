// AI-generated (Claude)
// The items of a Compose dropdown menu, in groups with a line between them. Goes inside a
// DropdownMenu, whose trigger is whatever opens it.
import {
  Column,
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Text,
  useMaterialColors,
} from '@expo/ui/jetpack-compose';
import { padding } from '@expo/ui/jetpack-compose/modifiers';

import type { HeaderMenuGroup } from '../header-menu';
import { M3Icon } from './icon';

export function M3MenuItems({
  groups,
  onChosen,
}: {
  groups: readonly HeaderMenuGroup[];
  /** Before an item does what it says: closes the menu. */
  onChosen: () => void;
}) {
  const palette = useMaterialColors();
  return (
    <DropdownMenu.Items>
      {groups.map((group, index) => (
        <Column key={group.title ?? index}>
          {index > 0 ? <HorizontalDivider /> : null}
          {group.title ? (
            <Text
              color={palette.primary}
              style={{ typography: 'labelMedium' }}
              modifiers={[padding(12, 8, 12, 4)]}>
              {group.title}
            </Text>
          ) : null}
          {group.items.map((item, place) => (
            <DropdownMenuItem
              key={place}
              enabled={!item.disabled}
              onClick={() => {
                onChosen();
                item.onPress();
              }}>
              {item.icon ? (
                <DropdownMenuItem.LeadingIcon>
                  <M3Icon symbol={item.icon} />
                </DropdownMenuItem.LeadingIcon>
              ) : null}
              <DropdownMenuItem.Text>
                <Text>{item.label}</Text>
              </DropdownMenuItem.Text>
              {item.selected ? (
                <DropdownMenuItem.TrailingIcon>
                  <M3Icon name="check" tint={palette.primary} />
                </DropdownMenuItem.TrailingIcon>
              ) : null}
            </DropdownMenuItem>
          ))}
        </Column>
      ))}
    </DropdownMenu.Items>
  );
}
