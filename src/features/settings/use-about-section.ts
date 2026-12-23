// AI-generated (Claude)
// The end of Settings: what this build is, and the problem log. Nothing leaves the
// device unless the diver shares it.
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useCallback, useState } from 'react';
import { Alert, Linking } from 'react-native';

import { t } from '@/i18n';
import { clearDiagnostics, readDiagnostics } from '@/lib/diagnostics';
import type { AboutInfo } from '@/models/about';
import { diagnosticsSummary } from '@/models/diagnostics';

export type AboutSection = {
  /** Version and licence facts for the About section. */
  about: AboutInfo;
  /** Opens the source repository, which the GPL notice points at. */
  openSource: () => void;
  /** e.g. "3 entries, last on 2026-08-16", or "No problems recorded". */
  diagnostics: string;
  /** Hands the problem log to the share sheet. Nothing leaves the device first. */
  shareDiagnostics: () => void;
  clearDiagnostics: () => void;
};

function aboutInfo(): AboutInfo {
  const extra = Constants.expoConfig?.extra ?? {};
  const core = (extra.core ?? {}) as { commit?: string; version?: string };
  return {
    appVersion: Constants.expoConfig?.version ?? '0.0.0',
    buildNumber: Constants.expoConfig?.ios?.buildNumber ?? '',
    coreCommit: core.commit ?? 'unknown',
    coreVersion: core.version ?? 'unknown',
    sourceUrl: typeof extra.sourceUrl === 'string' ? extra.sourceUrl : '',
  };
}

export function useAboutSection(): AboutSection {
  const about = aboutInfo();
  const [diagnostics, setDiagnostics] = useState(() => diagnosticsSummary(readDiagnostics()));

  const openSource = useCallback(() => {
    if (about.sourceUrl !== '') {
      void Linking.openURL(about.sourceUrl);
    }
  }, [about.sourceUrl]);

  const shareDiagnostics = useCallback(() => {
    void (async () => {
      const log = readDiagnostics();
      if (log.trim() === '') {
        Alert.alert(t('settingsScreen.nothingToShare'), t('settingsScreen.nothingToShareMessage'));
        return;
      }
      // Copied under a name that says what it is, because the name is what the
      // receiving app shows.
      const target = new File(Paths.cache, 'subsurface-problems.txt');
      if (target.exists) {
        target.delete();
      }
      target.create();
      target.write(log);
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert(t('settingsScreen.problemLog'), log);
        return;
      }
      await Sharing.shareAsync(target.uri, {
        UTI: 'public.plain-text',
        mimeType: 'text/plain',
        dialogTitle: t('settingsScreen.shareProblemLog'),
      });
    })();
  }, []);

  const clear = useCallback(() => {
    clearDiagnostics();
    setDiagnostics(diagnosticsSummary(''));
  }, []);

  return { about, openSource, diagnostics, shareDiagnostics, clearDiagnostics: clear };
}
