// AI-generated (Claude)
// The end of Settings: the problem log, and what this build is. Nothing leaves the device
// unless the diver shares it.
import Constants from 'expo-constants';
import { File } from 'expo-file-system';
import { useState } from 'react';
import { Alert, Linking } from 'react-native';

import { ActionRow, Section, ValueRow } from '@/components/native-rows';
import { t } from '@/i18n';
import { alertFailure } from '@/lib/alerts';
import { clearDiagnostics, readDiagnostics } from '@/lib/diagnostics';
import { writeText } from '@/lib/files';
import { fromNativePath } from '@/lib/native-path';
import { shareFile } from '@/lib/share-file';
import { aboutRows, type AboutInfo } from '@/models/about';
import { diagnosticsSummary } from '@/models/diagnostics';

import { settingsIcon } from './settings-icon';

export function ProblemsSection() {
  // e.g. "3 entries, last on 2026-08-16", or "No problems recorded".
  const [summary, setSummary] = useState(() => diagnosticsSummary(readDiagnostics()));

  const share = async () => {
    const log = readDiagnostics();
    if (log.trim() === '') {
      Alert.alert(t('settingsScreen.nothingToShare'), t('settingsScreen.nothingToShareMessage'));
      return;
    }
    await shareFile(
      'subsurface-problems.txt',
      (path) => writeText(new File(fromNativePath(path)), log),
      {
        UTI: 'public.plain-text',
        mimeType: 'text/plain',
        dialogTitle: t('settingsScreen.shareProblemLog'),
        unavailable: () => Alert.alert(t('settingsScreen.problemLog'), log),
      },
    );
  };

  return (
    <Section title={t('settingsScreen.problems')} footer={t('about.privacy')}>
      <ValueRow label={t('settingsScreen.problemLog')} value={summary} />
      <ActionRow
        label={t('settingsScreen.shareProblemLog')}
        icon={settingsIcon('square.and.arrow.up')}
        onPress={() =>
          void share().catch((error) => alertFailure(t('alerts.logFailed'), error))
        }
      />
      <ActionRow
        label={t('settingsScreen.clearProblemLog')}
        icon={settingsIcon('trash')}
        destructive
        onPress={() => {
          clearDiagnostics();
          setSummary(diagnosticsSummary(''));
        }}
      />
    </Section>
  );
}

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

export function AboutSection() {
  const about = aboutInfo();
  return (
    <Section
      title={t('settingsScreen.about')}
      footer={`${t('disclaimer.diveData')}\n\n${t('about.license')} ${t('about.source')}`}>
      {aboutRows(about).map((row) => (
        <ValueRow key={row.label} label={row.label} value={row.value} />
      ))}
      {/* The source repository, which the GPL notice points at. */}
      <ActionRow
        label={t('settingsScreen.sourceCode')}
        icon={settingsIcon('arrow.up.right.square')}
        onPress={() => {
          if (about.sourceUrl !== '') {
            void Linking.openURL(about.sourceUrl);
          }
        }}
      />
    </Section>
  );
}
