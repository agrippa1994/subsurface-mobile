// AI-generated (Claude)
import { useIsFocused } from 'expo-router';
import { useState } from 'react';

/**
 * Whether a dropdown menu is open, and the setter. A menu is a window of its own: opened for a
 * tap that JavaScript came round to only after its screen was left, it lay over the next
 * screen and took the first tap there. So it closes with its screen, and stays closed.
 */
export function useMenuOpen() {
  const focused = useIsFocused();
  const [open, setOpen] = useState(false);
  if (open && !focused) {
    setOpen(false);
  }
  return [open && focused, setOpen] as const;
}
