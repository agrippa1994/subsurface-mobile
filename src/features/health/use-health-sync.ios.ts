// AI-generated (Claude)
// Keeps Apple Health in step with the logbook while the sync is switched on in
// Settings: after every change to the dive list (load, import, download, edit,
// undo), a moment later so a burst of edits is one sync, and whenever the app
// comes back to the foreground, since the diver may have deleted workouts in the
// Health app meanwhile.
//
// The work itself is in src/lib/health/health-sync.ts.

import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { canWriteHealth } from '../../../modules/dive-health/src';
import { enableHealth, syncHealth } from '@/lib/health/health-sync';
import { useDives } from '@/queries/logbook';
import { useGradientFactors, useSettings } from '@/queries/settings';

/** How long the dive list has to stay still before a sync starts. */
const SETTLE_MS = 2000;

export function useHealthSync(): void {
  const { appleHealth } = useSettings();
  const { data: dives } = useDives();
  const gf = useGradientFactors();
  const [wake, setWake] = useState(0);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setWake((n) => n + 1);
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => enableHealth(appleHealth), [appleHealth]);

  useEffect(() => {
    // Access withdrawn in the Health app leaves the switch on but writes nothing;
    // Settings says why.
    if (!appleHealth || !dives || !canWriteHealth()) {
      return;
    }
    const timer = setTimeout(() => void syncHealth(gf), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [appleHealth, dives, gf, wake]);
}
