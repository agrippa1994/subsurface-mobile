// AI-generated (Claude)
// Settings. What the sections do is in use-settings-screen.ts.
import { Fragment, type ReactNode } from 'react';
import { Platform } from 'react-native';

import {
  ActionRow,
  MenuRow,
  NativeForm,
  Section,
  SegmentedRow,
  StepperRow,
  SwitchRow,
  ValueRow,
} from '@/components/native-rows';
import type { SegmentedRowProps } from '@/components/native-rows.types';
import type { SFSymbol } from '@/constants/symbols';
import { useHealthSection } from '@/features/health/use-health-section';
import { t } from '@/i18n';
import type { Units } from '@/models';
import { aboutRows, licenseNotice, privacyNotice, sourceNotice } from '@/models/about';
import { diveDataDisclaimer } from '@/models/disclaimer';
import { GF_RANGE, PROFILE_TOGGLES, SETTINGS_FOOTERS } from '@/models/settings';
import { UNIT_PRESET_OPTIONS, UNIT_ROWS, unitsSummary } from '@/models/units';

import { useSettingsScreen } from './use-settings-screen';

const IOS = Platform.OS === 'ios';

/** Android's settings begin a row that does something with an icon. iOS has plain text there. */
const icon = (symbol: SFSymbol) => (IOS ? undefined : symbol);

/** Two units side by side, but not on iOS, whose segments would not say what they are of. */
const UnitRow: (props: SegmentedRowProps<string>) => ReactNode = IOS ? MenuRow : SegmentedRow;

export function SettingsScreen() {
  const screen = useSettingsScreen();
  const health = useHealthSection();
  const { transfer, diveComputers, defaultCylinder, ssi, git, mcp } = screen;

  return (
    <NativeForm>
      <Section
        title={t('settingsScreen.units')}
        footer={
          screen.showUnitRows
            ? t('settingsScreen.unitsEach')
            : `${unitsSummary(screen.units)} ${t('settingsScreen.unitsCustom')}`
        }>
        <SegmentedRow
          label={t('settingsScreen.measurements')}
          labelHidden
          options={UNIT_PRESET_OPTIONS}
          value={screen.unitPreset}
          onChange={screen.setUnitPreset}
        />
        {screen.showUnitRows
          ? UNIT_ROWS.map((row) => (
              <UnitRow
                key={row.key}
                label={row.label}
                options={row.options}
                value={screen.units[row.key]}
                onChange={(value) => screen.setUnit(row.key, value as Units[typeof row.key])}
              />
            ))
          : null}
      </Section>

      <Section title={t('settingsScreen.decompression')} footer={SETTINGS_FOOTERS.decompression}>
        <StepperRow
          label={`${t('plannerSettings.label.gfLow')}  ${screen.gfLow}%`}
          value={screen.gfLow}
          {...GF_RANGE}
          onChange={screen.setGfLow}
        />
        <StepperRow
          label={`${t('plannerSettings.label.gfHigh')}  ${screen.gfHigh}%`}
          value={screen.gfHigh}
          {...GF_RANGE}
          onChange={screen.setGfHigh}
        />
      </Section>

      <Section title={t('common.profile')} footer={SETTINGS_FOOTERS.profile}>
        {PROFILE_TOGGLES.map((toggle) => (
          <SwitchRow
            key={toggle.key}
            label={toggle.label}
            value={screen.profile[toggle.key]}
            onChange={(on) => screen.setProfile({ [toggle.key]: on })}
          />
        ))}
      </Section>

      <Section title={t('settingsScreen.newDives')} footer={SETTINGS_FOOTERS.newDives}>
        <MenuRow
          label={t('settingsScreen.defaultCylinder')}
          value={defaultCylinder.value}
          shown={defaultCylinder.label}
          options={defaultCylinder.options}
          onChange={defaultCylinder.set}
        />
      </Section>

      <Section title={t('common.logbook')}>
        <ValueRow inline label={t('common.dives')} value={String(screen.diveCount)} />
        <ValueRow inline label={t('common.diveSites')} value={String(screen.siteCount)} />
        <ValueRow inline label={t('common.trips')} value={String(screen.tripCount)} />
        <ActionRow
          label={t('settingsScreen.ungroupAll')}
          icon={icon('trash')}
          destructive
          onPress={screen.ungroupDives}
        />
      </Section>

      <Section
        title={t('settingsScreen.transfer')}
        footer={IOS ? t('settingsScreen.transferIos') : t('settingsScreen.transferAndroid')}>
        <ActionRow
          label={t('common.downloadFromComputer')}
          icon={icon('arrow.down.circle')}
          opens
          onPress={diveComputers.open}
        />
        <ActionRow
          label={t('settingsScreen.importDives')}
          icon={icon('square.and.arrow.down')}
          disabled={transfer.busy}
          onPress={transfer.importFile}
        />
        <ActionRow
          label={t('settingsScreen.exportAndShare')}
          icon={icon('square.and.arrow.up')}
          disabled={transfer.busy}
          onPress={transfer.shareLogbook}
        />
        <ActionRow
          label={t('settingsScreen.exportBackup')}
          icon={icon('square.and.arrow.up')}
          disabled={transfer.busy}
          onPress={transfer.shareBackup}
        />
        <ActionRow
          label={t('settingsScreen.openLogbook')}
          icon={icon('folder')}
          destructive
          disabled={transfer.busy}
          onPress={transfer.openLogbook}
        />
        <ActionRow
          label={t('settingsScreen.forgetComputers')}
          icon={icon('trash')}
          destructive
          disabled={diveComputers.remembered === 0}
          onPress={diveComputers.forget}
        />
      </Section>

      <Section
        title={t('nav.ssi')}
        footer={IOS ? t('settingsScreen.ssiIos') : t('settingsScreen.ssiAndroid')}>
        <ValueRow label={t('common.account')} value={ssi.account ?? t('dive.ssi.notSignedIn')} />
        <ValueRow label={t('common.diveSites')} value={ssi.siteCatalogue} />
        <ActionRow
          label={t('settingsScreen.ssiAccount')}
          icon={icon('person.fill.checkmark')}
          opens
          onPress={ssi.open}
        />
      </Section>

      <Section title={t('nav.gitSync')} footer={t('settingsScreen.gitFooter')}>
        <ValueRow label={t('gitScreen.repository')} value={git.repository} />
        <ValueRow label={t('gitScreen.lastSync')} value={git.lastSync} />
        {git.ready ? (
          <ActionRow
            label={git.busy ? t('gitScreen.syncing') : t('settingsScreen.syncNow')}
            icon={icon('clock.arrow.circlepath')}
            disabled={git.busy}
            onPress={git.sync}
          />
        ) : null}
        <ActionRow
          label={t('settingsScreen.gitSyncSettings')}
          icon={icon('gearshape')}
          opens
          onPress={git.open}
        />
      </Section>

      {health.available ? (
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
      ) : null}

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
              icon={icon('doc.on.doc')}
              onPress={() => mcp.copyUrl(url)}
            />
          </Fragment>
        ))}
      </Section>

      <Section title={t('settingsScreen.problems')} footer={privacyNotice()}>
        <ValueRow label={t('settingsScreen.problemLog')} value={screen.diagnostics} />
        <ActionRow
          label={t('settingsScreen.shareProblemLog')}
          icon={icon('square.and.arrow.up')}
          onPress={screen.shareDiagnostics}
        />
        <ActionRow
          label={t('settingsScreen.clearProblemLog')}
          icon={icon('trash')}
          destructive
          onPress={screen.clearDiagnostics}
        />
      </Section>

      <Section
        title={t('settingsScreen.about')}
        footer={`${diveDataDisclaimer()}\n\n${licenseNotice()} ${sourceNotice()}`}>
        {aboutRows(screen.about).map((row) => (
          <ValueRow key={row.label} label={row.label} value={row.value} />
        ))}
        <ActionRow
          label={t('settingsScreen.sourceCode')}
          icon={icon('arrow.up.right.square')}
          onPress={screen.openSource}
        />
      </Section>
    </NativeForm>
  );
}
