// AI-generated (Claude)
// The way from a form to the SSI site picker and back. The picker is a native modal route
// (src/app/ssi-site-picker), so what it is asked for goes past the router: a callback is
// nothing a URL can carry, and the form keeps its draft in its own screen.
import { useRouter } from 'expo-router';

import { createStore, useStore } from '@/lib/store';
import type { Position } from '@/models/coordinates';
import type { SsiSite } from '@/models/ssi/sites';

export type SsiPickerSession = {
  /** Where the dive was, to offer what is near. */
  position: Position | null;
  onSelect: (site: SsiSite) => void;
};

const session = createStore<SsiPickerSession | null>(null);

/** What the picker on screen was opened for, or null if nothing asked for it. */
export const useSsiPickerSession = () => useStore(session);
export const endSsiPickerSession = () => session.set(null);

/** Opens the picker for a form. Closed without a choice, it says nothing. */
export function useSsiSitePicker(): (next: SsiPickerSession) => void {
  const router = useRouter();
  return (next) => {
    session.set(next);
    router.push('/ssi-site-picker');
  };
}
