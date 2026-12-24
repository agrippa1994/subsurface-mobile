// AI-generated (Claude)
// Ephemeral picker callbacks keep the dive form's draft in its own screen;
// only a position crosses into the native modal route.
import { createStore, useStore } from '@/lib/store';
import type { SitePosition } from '@/models/ssi/site-browse';
import type { SsiSite } from '@/models/ssi/sites';

export type SsiPickerSession = {
  position: SitePosition | null;
  onSelect: (site: SsiSite) => void;
  onClose: () => void;
};

const session = createStore<SsiPickerSession | null>(null);

export const setSsiPickerSession = session.set;
export const useSsiPickerSession = () => useStore(session);
