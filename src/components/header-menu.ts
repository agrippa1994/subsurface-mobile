// AI-generated (Claude)
// What a menu in a header is made of, on every platform: native-rows.types.ts, for headers.
import type { SFSymbol } from '@/constants/symbols';
import { useHistoryMenu } from '@/hooks/use-history-actions';

export type HeaderMenuItem = {
  label: string;
  icon?: SFSymbol;
  /** The one in force among its neighbours, which has a check mark. */
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

/** Items that belong together, under a heading if there is more to say about them. */
export type HeaderMenuGroup = { title?: string; items: readonly HeaderMenuItem[] };

/** Undo and redo; none while the history is empty, so that their menu can stay away. */
export function useHistoryItems(): HeaderMenuItem[] {
  const menu = useHistoryMenu();
  return menu
    ? [
        {
          label: menu.undoTitle,
          icon: 'arrow.uturn.backward',
          disabled: !menu.canUndo,
          onPress: menu.undo,
        },
        {
          label: menu.redoTitle,
          icon: 'arrow.uturn.forward',
          disabled: !menu.canRedo,
          onPress: menu.redo,
        },
      ]
    : [];
}
