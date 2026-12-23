// AI-generated (Claude)
// Settings, iOS variant: a native Form, so the rows, grouping and controls are
// the system's own.
import {
  Button,
  Form,
  Host,
  LabeledContent,
  Picker,
  Section,
  Stepper,
  Text,
  Toggle,
} from '@expo/ui/swift-ui';
import { disabled, pickerStyle, tag, textSelection } from '@expo/ui/swift-ui/modifiers';
import { Fragment } from 'react';

import { useHealthSection } from '@/features/health/use-health-section';
import { useSettingsScreen } from './use-settings-screen';
import { aboutRows, licenseNotice, privacyNotice, sourceNotice } from '@/models/about';
import { diveDataDisclaimer } from '@/models/disclaimer';
import { GF_RANGE, PROFILE_TOGGLES, SETTINGS_FOOTERS } from '@/models/settings';
import type { Units } from '@/models';
import {
  UNIT_PRESET_OPTIONS,
  UNIT_ROWS,
  unitsSummary,
  type UnitPresetChoice,
} from '@/models/units';
import { t } from '@/i18n';

export function SettingsScreen() {
  const screen = useSettingsScreen();
  const health = useHealthSection();

  return (
    <Host style={{ flex: 1 }} useViewportSizeMeasurement>
      <Form>
        <Section
          title={t('settingsScreen.units')}
          footer={
            <Text>
              {screen.showUnitRows
                ? t('settingsScreen.unitsEach')
                : `${unitsSummary(screen.units)} ${t('settingsScreen.unitsCustom')}`}
            </Text>
          }>
          <Picker
            label={t('settingsScreen.measurements')}
            selection={screen.unitPreset}
            onSelectionChange={(value: string) => screen.setUnitPreset(value as UnitPresetChoice)}
            modifiers={[pickerStyle('segmented')]}>
            {UNIT_PRESET_OPTIONS.map((option) => (
              <Text key={option.value} modifiers={[tag(option.value)]}>
                {option.label}
              </Text>
            ))}
          </Picker>
          {screen.showUnitRows
            ? UNIT_ROWS.map((row) => (
                <Picker
                  key={row.key}
                  label={row.label}
                  selection={screen.units[row.key]}
                  onSelectionChange={(value: string) =>
                    screen.setUnit(row.key, value as Units[typeof row.key])
                  }
                  modifiers={[pickerStyle('menu')]}>
                  {row.options.map((option) => (
                    <Text key={option.value} modifiers={[tag(option.value)]}>
                      {option.label}
                    </Text>
                  ))}
                </Picker>
              ))
            : null}
        </Section>

        <Section title={t('settingsScreen.decompression')} footer={<Text>{SETTINGS_FOOTERS.decompression}</Text>}>
          <Stepper
            label={`${t('plannerSettings.label.gfLow')}  ${screen.gfLow}%`}
            value={screen.gfLow}
            min={GF_RANGE.min}
            max={GF_RANGE.max}
            step={1}
            onValueChange={screen.setGfLow}
          />
          <Stepper
            label={`${t('plannerSettings.label.gfHigh')}  ${screen.gfHigh}%`}
            value={screen.gfHigh}
            min={GF_RANGE.min}
            max={GF_RANGE.max}
            step={1}
            onValueChange={screen.setGfHigh}
          />
        </Section>

        <Section title={t('common.profile')} footer={<Text>{SETTINGS_FOOTERS.profile}</Text>}>
          {PROFILE_TOGGLES.map((toggle) => (
            <Toggle
              key={toggle.key}
              label={toggle.label}
              isOn={screen.profile[toggle.key]}
              onIsOnChange={(on: boolean) => screen.setProfile({ [toggle.key]: on })}
            />
          ))}
        </Section>

        <Section title={t('settingsScreen.newDives')} footer={<Text>{SETTINGS_FOOTERS.newDives}</Text>}>
          <Picker
            label={t('settingsScreen.defaultCylinder')}
            selection={screen.defaultCylinder.value}
            onSelectionChange={(value: string) => screen.defaultCylinder.set(value)}
            modifiers={[pickerStyle('menu')]}>
            {screen.defaultCylinder.options.map((option) => (
              <Text key={option.value || 'none'} modifiers={[tag(option.value)]}>
                {option.label}
              </Text>
            ))}
          </Picker>
        </Section>

        <Section title={t('common.logbook')}>
          <LabeledContent label={t('common.dives')}>
            <Text>{String(screen.diveCount)}</Text>
          </LabeledContent>
          <LabeledContent label={t('common.diveSites')}>
            <Text>{String(screen.siteCount)}</Text>
          </LabeledContent>
          <LabeledContent label={t('common.trips')}>
            <Text>{String(screen.tripCount)}</Text>
          </LabeledContent>
          <Button label={t('settingsScreen.ungroupAll')} role="destructive" onPress={screen.ungroupDives} />
        </Section>

        <Section
          title={t('settingsScreen.transfer')}
          footer={
            <Text>
              {t('settingsScreen.transferIos')}
            </Text>
          }>
          <Button label={t('common.downloadFromComputer')} onPress={screen.diveComputers.open} />
          <Button
            label={t('settingsScreen.importDives')}
            modifiers={[disabled(screen.transfer.busy)]}
            onPress={screen.transfer.importFile}
          />
          <Button
            label={t('settingsScreen.exportAndShare')}
            modifiers={[disabled(screen.transfer.busy)]}
            onPress={screen.transfer.shareLogbook}
          />
          <Button
            label={t('settingsScreen.exportBackup')}
            modifiers={[disabled(screen.transfer.busy)]}
            onPress={screen.transfer.shareBackup}
          />
          <Button
            label={t('settingsScreen.openLogbook')}
            role="destructive"
            modifiers={[disabled(screen.transfer.busy)]}
            onPress={screen.transfer.openLogbook}
          />
          <Button
            label={t('settingsScreen.forgetComputers')}
            role="destructive"
            modifiers={[disabled(screen.diveComputers.remembered === 0)]}
            onPress={screen.diveComputers.forget}
          />
        </Section>

        <Section
          title={t('nav.ssi')}
          footer={
            <Text>
              {t('settingsScreen.ssiIos')}
            </Text>
          }>
          <LabeledContent label={t('common.account')}>
            <Text>{screen.ssi.account ?? t('dive.ssi.notSignedIn')}</Text>
          </LabeledContent>
          <LabeledContent label={t('common.diveSites')}>
            <Text>{screen.ssi.siteCatalogue}</Text>
          </LabeledContent>
          <Button label={t('settingsScreen.ssiAccount')} onPress={screen.ssi.open} />
        </Section>

        <Section
          title={t('nav.gitSync')}
          footer={
            <Text>
              {t('settingsScreen.gitFooter')}
            </Text>
          }>
          <LabeledContent label={t('gitScreen.repository')}>
            <Text>{screen.git.repository}</Text>
          </LabeledContent>
          <LabeledContent label={t('gitScreen.lastSync')}>
            <Text>{screen.git.lastSync}</Text>
          </LabeledContent>
          {screen.git.ready ? (
            <Button
              label={screen.git.busy ? t('gitScreen.syncing') : t('settingsScreen.syncNow')}
              modifiers={[disabled(screen.git.busy)]}
              onPress={screen.git.sync}
            />
          ) : null}
          <Button label={t('settingsScreen.gitSyncSettings')} onPress={screen.git.open} />
        </Section>

        {health.available ? (
          <Section title={t('health.section')} footer={<Text>{t('health.footer')}</Text>}>
            <Toggle label={t('health.toggle')} modifiers={[disabled(!health.on && health.busy)]} isOn={health.on} onIsOnChange={health.setOn} />
            <LabeledContent label={t('health.status.label')}>
              <Text>{health.status}</Text>
            </LabeledContent>
            {health.on ? (
              <>
                <LabeledContent label={t('health.lastSync')}>
                  <Text>{health.lastSync}</Text>
                </LabeledContent>
                <Button
                  label={t('health.syncNow')}
                  modifiers={[disabled(health.busy)]}
                  onPress={health.syncNow}
                />
              </>
            ) : null}
            <Button
              label={t('health.removeAll')}
              role="destructive"
              modifiers={[disabled(health.busy)]}
              onPress={health.removeAll}
            />
          </Section>
        ) : null}

        <Section
          title={t('settingsScreen.mcpServer')}
          footer={
            <Text>
              {t('settingsScreen.mcpFooter')}
            </Text>
          }>
          <Toggle label={t('settingsScreen.runMcpServer')} isOn={screen.mcp.on} onIsOnChange={screen.mcp.setOn} />
          {screen.mcp.running ? (
            <Toggle label={t('settingsScreen.allowMcpEdits')} isOn={screen.mcp.edits} onIsOnChange={screen.mcp.setEdits} />
          ) : null}
          <LabeledContent label={t('settingsScreen.status')}>
            <Text>{screen.mcp.status}</Text>
          </LabeledContent>
          {screen.mcp.urls.map(({ kind, url }) => (
            <Fragment key={url}>
              <LabeledContent label={kind}>
                <Text modifiers={[textSelection(true)]}>{url}</Text>
              </LabeledContent>
              <Button
                label={screen.mcp.copied === url ? t('diveForm.copied') : t('settingsScreen.copyUrl', { kind })}
                onPress={() => screen.mcp.copyUrl(url)}
              />
            </Fragment>
          ))}
        </Section>

        <Section title={t('settingsScreen.problems')} footer={<Text>{privacyNotice()}</Text>}>
          <LabeledContent label={t('settingsScreen.problemLog')}>
            <Text>{screen.diagnostics}</Text>
          </LabeledContent>
          <Button label={t('settingsScreen.shareProblemLog')} onPress={screen.shareDiagnostics} />
          <Button label={t('settingsScreen.clearProblemLog')} role="destructive" onPress={screen.clearDiagnostics} />
        </Section>

        <Section title={t('settingsScreen.about')} footer={<Text>{`${diveDataDisclaimer()}\n\n${licenseNotice()} ${sourceNotice()}`}</Text>}>
          {aboutRows(screen.about).map((row) => (
            <LabeledContent key={row.label} label={row.label}>
              <Text>{row.value}</Text>
            </LabeledContent>
          ))}
          <Button label={t('settingsScreen.sourceCode')} onPress={screen.openSource} />
        </Section>

      </Form>
    </Host>
  );
}
