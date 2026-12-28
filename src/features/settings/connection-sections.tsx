// AI-generated (Claude)
// The sections of Settings on what the app talks to: SSI, a Git server, Apple Health, and
// whoever connects to its MCP server. Each says where things stand; SSI and Git are set up
// on screens of their own.
import { useRouter } from 'expo-router';
import { Fragment } from 'react';
import { Platform } from 'react-native';

import { ActionRow, Section, SwitchRow, ValueRow } from '@/components/native-rows';
import { useGitSection } from '@/features/git/use-git-section';
import { useHealthSection } from '@/features/health/use-health-section';
import { useMcpSection } from '@/features/mcp/use-mcp-section';
import { t } from '@/i18n';
import { ssiCatalogueText } from '@/models/ssi/site-catalogue';
import { useSsiAccount, useSsiSiteIndexInfo } from '@/queries/ssi';

import { settingsIcon } from './settings-icon';

/** An account on someone else's server: the signing in is on its own screen. */
export function SsiSection() {
  const router = useRouter();
  const account = useSsiAccount();
  const catalogue = useSsiSiteIndexInfo();
  return (
    <Section
      title={t('nav.ssi')}
      footer={Platform.OS === 'ios' ? t('settingsScreen.ssiIos') : t('settingsScreen.ssiAndroid')}>
      <ValueRow label={t('common.account')} value={account.data?.email ?? t('dive.ssi.notSignedIn')} />
      <ValueRow label={t('common.diveSites')} value={ssiCatalogueText(catalogue.data?.count ?? 0)} />
      <ActionRow
        label={t('settingsScreen.ssiAccount')}
        icon={settingsIcon('person.fill.checkmark')}
        opens
        onPress={() => router.push('/settings/ssi')}
      />
    </Section>
  );
}

export function GitSection() {
  const git = useGitSection();
  return (
    <Section title={t('nav.gitSync')} footer={t('settingsScreen.gitFooter')}>
      <ValueRow label={t('gitScreen.repository')} value={git.repository} />
      <ValueRow label={t('gitScreen.lastSync')} value={git.lastSync} />
      {git.ready ? (
        <ActionRow
          label={git.busy ? t('gitScreen.syncing') : t('settingsScreen.syncNow')}
          icon={settingsIcon('clock.arrow.circlepath')}
          disabled={git.busy}
          onPress={git.sync}
        />
      ) : null}
      <ActionRow
        label={t('settingsScreen.gitSyncSettings')}
        icon={settingsIcon('gearshape')}
        opens
        onPress={git.open}
      />
    </Section>
  );
}

/** Nothing on a device without Health: Android, and some iPads. */
export function HealthSection() {
  const health = useHealthSection();
  if (!health.available) {
    return null;
  }
  return (
    <Section title={t('health.section')} footer={t('health.footer')}>
      <SwitchRow
        label={t('health.toggle')}
        disabled={!health.on && health.busy}
        value={health.on}
        onChange={health.setOn}
      />
      <ValueRow label={t('health.status.label')} value={health.status} />
      {health.on ? (
        <>
          <ValueRow label={t('health.lastSync')} value={health.lastSync} />
          <ActionRow label={t('health.syncNow')} disabled={health.busy} onPress={health.syncNow} />
        </>
      ) : null}
      <ActionRow
        label={t('health.removeAll')}
        destructive
        disabled={health.busy}
        onPress={health.removeAll}
      />
    </Section>
  );
}

export function McpSection() {
  const mcp = useMcpSection();
  return (
    <Section title={t('settingsScreen.mcpServer')} footer={t('settingsScreen.mcpFooter')}>
      <SwitchRow label={t('settingsScreen.runMcpServer')} value={mcp.on} onChange={mcp.setOn} />
      {mcp.running ? (
        <SwitchRow
          label={t('settingsScreen.allowMcpEdits')}
          value={mcp.edits}
          onChange={mcp.setEdits}
        />
      ) : null}
      <ValueRow label={t('settingsScreen.status')} value={mcp.status} />
      {mcp.urls.map(({ kind, url }) => (
        <Fragment key={url}>
          <ValueRow label={kind} value={url} selectable />
          <ActionRow
            label={mcp.copied === url ? t('diveForm.copied') : t('settingsScreen.copyUrl', { kind })}
            icon={settingsIcon('doc.on.doc')}
            onPress={() => mcp.copyUrl(url)}
          />
        </Fragment>
      ))}
    </Section>
  );
}
