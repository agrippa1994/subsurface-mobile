// AI-generated (Claude)
// The git sync screen: the sync itself, the repository, the SSH key and the servers.
//
// Plain React Native, like the SSI account screen and for the same reason
// (src/components/form.tsx): it is mostly text fields.

import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { FormButtonRow, FormSection, FormValueRow } from '@/components/form';
import { FormPage } from '@/components/form-page';
import { Spacing } from '@/constants/theme';
import { useGitSyncRunner } from '@/features/git/use-git-sync-runner';
import { useTheme } from '@/hooks/use-theme';
import { alertFailure, confirm } from '@/lib/alerts';
import { formatInstant } from '@/models/date-format';
import { describeHead, describeServerState } from '@/models/git/presentation';
import {
  useDisconnectSync,
  useForgetHostKey,
  useGitStatus,
  useGitSyncConfig,
} from '@/queries/git-sync';
import { t } from '@/i18n';

import { KeySection } from './key-section';
import { RepositorySection } from './repository-section';
import { useRepositoryForm } from './use-repository-form';

export function GitSyncScreen() {
  const theme = useTheme();
  const config = useGitSyncConfig();
  const configured = config.url !== '';
  const repository = useRepositoryForm(config);
  const disconnect = useDisconnectSync();

  const askToDisconnect = () =>
    confirm({
      title: t('gitScreen.offTitle'),
      message: t('gitScreen.offMessage'),
      action: t('gitScreen.turnOff'),
      destructive: true,
      onConfirm: () =>
        disconnect.mutate(undefined, {
          onSuccess: () => repository.form.reset({ ...repository.form.state.values, url: '' }),
          onError: (error) => alertFailure(t('gitScreen.offFailed'), error),
        }),
    });

  return (
    <FormPage>
      <FormSection title={t('gitScreen.sync')} footer={t('gitScreen.syncFooter')}>
        {configured ? (
          <SyncRows lastSyncAt={config.lastSyncAt} />
        ) : (
          <Text style={[styles.note, { color: theme.textSecondary }]}>
            {t('gitScreen.notConfigured')}
          </Text>
        )}
      </FormSection>
      <RepositorySection repository={repository} />
      <KeySection />
      <TrustedServers hosts={config.knownHosts} />
      {configured ? (
        <FormSection>
          <FormButtonRow label={t('gitScreen.turnOffSync')} destructive onPress={askToDisconnect} />
        </FormSection>
      ) : null}
    </FormPage>
  );
}

/** Where the sync stands, and the ways to run it. */
function SyncRows({ lastSyncAt }: { lastSyncAt: number | null }) {
  const theme = useTheme();
  const { data: status } = useGitStatus(true);
  const runner = useGitSyncRunner();
  const askToForcePull = () =>
    confirm({
      title: t('gitScreen.forcePullTitle'),
      message: t('gitScreen.forcePullMessage'),
      action: t('gitScreen.forcePullAction'),
      destructive: true,
      onConfirm: () => runner.run('force-pull'),
    });
  return (
    <>
      <FormValueRow
        label={t('gitScreen.lastSync')}
        value={lastSyncAt === null ? t('gitScreen.never') : formatInstant(lastSyncAt)}
        lines={1}
      />
      <FormValueRow
        label={t('gitScreen.commit')}
        value={status ? describeHead(status.head, (date) => formatInstant(Number(date))) : '...'}
        lines={1}
      />
      <FormValueRow
        label={t('gitScreen.server')}
        value={status ? describeServerState(status) : '...'}
        lines={1}
      />
      {runner.busy ? (
        <View style={styles.pending}>
          <ActivityIndicator />
          <Text style={{ color: theme.textSecondary }}>{t('gitScreen.syncing')}</Text>
        </View>
      ) : (
        <>
          <FormButtonRow label={t('gitScreen.commitAndPush')} onPress={() => runner.run('sync')} />
          <FormButtonRow label={t('gitScreen.pull')} onPress={() => runner.run('pull')} />
          <FormButtonRow label={t('gitScreen.forcePull')} destructive onPress={askToForcePull} />
        </>
      )}
    </>
  );
}

/** The servers whose host key was vouched for. A tap forgets one. */
function TrustedServers({ hosts }: { hosts: Readonly<Record<string, string>> }) {
  const forgetHost = useForgetHostKey();
  const entries = Object.entries(hosts);
  if (entries.length === 0) {
    return null;
  }
  const askToForget = (host: string) =>
    confirm({
      title: t('gitScreen.forgetTitle', { host }),
      message: t('gitScreen.forgetMessage'),
      action: t('common.forget'),
      destructive: true,
      onConfirm: () => forgetHost.mutate(host),
    });
  return (
    <FormSection title={t('gitScreen.trustedServers')} footer={t('gitScreen.trustedFooter')}>
      {entries.map(([host, fingerprint]) => (
        <FormButtonRow
          key={host}
          label={host}
          value={fingerprint}
          onPress={() => askToForget(host)}
        />
      ))}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  note: {
    fontSize: 15,
  },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});
