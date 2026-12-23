// AI-generated (Claude)
// The sections of the planner, Android variant, in Compose.
import { Host } from '@/components/material/host';
import {
  Column,
  LazyColumn,
  LinearProgressIndicator,
  Row,
  RNHostView,
  Text,
  useMaterialColors,
} from '@expo/ui/jetpack-compose';
import { fillMaxWidth, padding, weight } from '@expo/ui/jetpack-compose/modifiers';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { M3Icon } from '@/components/material/icon';
import {
  M3ActionRow,
  M3MenuRow,
  M3Section,
  M3SegmentedRow,
  M3StepperRow,
  M3SwitchRow,
  M3ValueRow,
} from '@/components/material/list';
import { M3WhenRows } from '@/components/material/when-rows';
import { ProfileChart } from '@/components/profile-chart';
import type { PlannerScreenState } from './use-planner-screen';
import { useTheme } from '@/hooks/use-theme';
import { PlanDecoMode } from '@/models';
import {
  cylinderSummary,
  DIVE_MODE_OPTIONS,
  formatMinutes,
  gasName,
  planDisclaimer,
  SETPOINT_RANGE,
  TIME_RANGE,
  WATER_OPTIONS,
  type PlanSegmentDraft,
} from '@/models/planner';
import { DECO_MODE_OPTIONS } from '@/models/planner-settings';
import { formatDepth } from '@/models/units';
import { useProfileSeries } from '@/queries/settings';
import { t } from '@/i18n';

function WarningRow({ text, color }: { text: string; color: string }) {
  return (
    <Row horizontalArrangement={{ spacedBy: 8 }} modifiers={[padding(16, 8, 16, 8)]}>
      <M3Icon symbol="exclamationmark.triangle" size={20} tint={color} />
      <Text color={color} style={{ typography: 'bodyMedium' }} modifiers={[weight(1)]}>
        {text}
      </Text>
    </Row>
  );
}

type Screen = { screen: PlannerScreenState };

/** One scrolling list of sections. */
export function PlanSections({ children }: { children: ReactNode }) {
  const palette = useMaterialColors();
  return (
    <Host style={{ flex: 1, backgroundColor: palette.surface }}>
      <LazyColumn contentPadding={{ bottom: 24 }}>{children}</LazyColumn>
    </Host>
  );
}

/** Why there is no plan, or what is wrong with it. */
export function PlanWarnings({ screen: { outcome, view } }: Screen) {
  const theme = useTheme();
  const palette = useMaterialColors();
  return (
    <>
      {outcome.kind !== 'planned' ? (
        <M3Section title={t('plannerScreen.noPlan')}>
          <WarningRow text={outcome.message} color={palette.error} />
        </M3Section>
      ) : null}
      {view && view.warnings.length > 0 ? (
        <M3Section title={t('toolsScreen.warnings', { count: view.warnings.length })}>
          {view.warnings.map((warning) => (
            <WarningRow
              key={warning.text}
              text={warning.text}
              color={warning.level === 'danger' ? palette.error : theme.warning}
            />
          ))}
        </M3Section>
      ) : null}
    </>
  );
}

function Level({ screen, segment, index }: Screen & { segment: PlanSegmentDraft; index: number }) {
  const { draft, planner } = screen;
  const cylinder = draft.cylinders.find((c) => c.key === segment.cylinderKey);
  return (
    <M3Section
      title={draft.segments.length > 1 ? t('toolsScreen.levelNumber', { number: index + 1 }) : t('toolsScreen.level')}
      footer={
        index === 0
          ? planner.dropStone
            ? t('toolsScreen.includesDescent')
            : t('toolsScreen.wholeTime')
          : t('toolsScreen.includesTravel')
      }>
      <M3StepperRow
        label={`${t('units.quantity.depth')}  ${screen.depthOf(segment)} ${screen.depthUnit}`}
        value={screen.depthOf(segment)}
        min={screen.depthRange.min}
        max={screen.depthRange.max}
        step={screen.depthRange.step}
        onChange={(value) => screen.setDepth(segment.key, value)}
      />
      <M3StepperRow
        label={`${t('toolsScreen.time')}  ${segment.minutes} min`}
        value={segment.minutes}
        min={TIME_RANGE.min}
        max={TIME_RANGE.max}
        step={TIME_RANGE.step}
        onChange={(value) => screen.setMinutes(segment.key, value)}
      />
      {draft.cylinders.length > 1 ? (
        <M3MenuRow
          label={t('toolsScreen.gas')}
          value={segment.cylinderKey}
          options={draft.cylinders.map((option) => ({
            value: option.key,
            label: gasName(option.o2Percent, option.hePercent),
          }))}
          onChange={(value) => screen.setSegmentGas(segment.key, value)}
        />
      ) : null}
      {screen.isCcr && screen.isDiluent(cylinder) ? (
        <M3StepperRow
          label={`${t('toolsScreen.setpoint')}  ${((segment.setpointMbar || planner.defaultSetpointMbar) / 1000).toFixed(2)} bar`}
          value={segment.setpointMbar || planner.defaultSetpointMbar}
          min={SETPOINT_RANGE.min}
          max={SETPOINT_RANGE.max}
          step={SETPOINT_RANGE.step}
          onChange={(value) => screen.setSetpoint(segment.key, value)}
        />
      ) : null}
      {screen.isPscr ? (
        <M3SwitchRow
          label={t('plannerScreen.onTheLoop')}
          value={segment.onLoop}
          onChange={(value) => screen.setOnLoop(segment.key, value)}
        />
      ) : null}
      {draft.segments.length > 1 ? (
        <M3ActionRow
          label={t('plannerScreen.removeLevel')}
          destructive
          onPress={() => screen.removeLevel(segment.key)}
        />
      ) : null}
    </M3Section>
  );
}

/** The dive as the diver plans it: its levels, cylinders and circumstances. */
export function PlanInputs({ screen }: Screen) {
  const { draft, units, planner } = screen;
  return (
    <>
      {screen.draft.segments.map((segment, index) => (
        <Level key={segment.key} screen={screen} segment={segment} index={index} />
      ))}

      <M3Section>
        <M3ActionRow label={t('plannerScreen.addLevel')} icon="plus" onPress={screen.addLevel} />
      </M3Section>

      <M3Section title={t('common.cylinders')}>
        {draft.cylinders.map((cylinder) => (
          <M3ActionRow
            key={cylinder.key}
            label={gasName(cylinder.o2Percent, cylinder.hePercent)}
            detail={cylinderSummary(cylinder, units)}
            opens
            onPress={() => screen.openCylinder(cylinder.key)}
          />
        ))}
        <M3ActionRow label={t('common.addCylinder')} icon="plus" onPress={screen.addCylinderAndOpen} />
      </M3Section>

      <M3Section title={t('common.dive')}>
        <M3WhenRows
          dateLabel={t('toolsScreen.startDate')}
          timeLabel={t('toolsScreen.startTime')}
          value={draft.when}
          onChange={(when) => screen.setDraft((d) => ({ ...d, when }))}
        />
        <M3MenuRow
          label={t('plannerScreen.decoModel')}
          value={planner.decoMode}
          options={DECO_MODE_OPTIONS}
          onChange={(decoMode) => screen.setPlanner({ decoMode })}
        />
        <M3MenuRow
          label={t('plannerScreen.diveMode')}
          value={draft.diveMode}
          options={DIVE_MODE_OPTIONS}
          onChange={screen.setMode}
        />
        {(screen.isCcr || screen.isPscr) && planner.decoMode !== PlanDecoMode.Recreational ? (
          <M3SwitchRow
            label={t('plannerScreen.bailout')}
            value={planner.doBailout}
            onChange={(doBailout) => screen.setPlanner({ doBailout })}
          />
        ) : null}
        <M3SegmentedRow
          label={t('common.water')}
          options={WATER_OPTIONS}
          value={draft.water}
          onChange={(water) => screen.setDraft((d) => ({ ...d, water }))}
        />
      </M3Section>
    </>
  );
}

/** What comes of it. Nothing while there is no plan. */
export function PlanResults({ screen }: Screen) {
  const { units, view, result } = screen;
  // The plan's profile draws what every dive profile does (Settings, Profile).
  const profileSeries = useProfileSeries();
  const theme = useTheme();
  const palette = useMaterialColors();
  if (!view || !result) {
    return null;
  }
  return (
  <>
    {view.stops.length > 0 ? (
      <M3Section title={t('plannerScreen.stops')}>
        {view.stops.map((stop) => (
          <M3ValueRow
            key={`${stop.depthMm}-${stop.endSec}`}
            inline
            label={t('toolsScreen.stopOn', { depth: formatDepth(stop.depthMm, units), gas: stop.gas })}
            value={formatMinutes(stop.durationSec)}
          />
        ))}
      </M3Section>
    ) : null}

    <M3Section
      title={t('toolsScreen.gas')}
      footer={screen.isCcr ? t('toolsScreen.closedLoop') : undefined}>
      {view.gasRows.map((row) => (
        <Column
          key={row.key}
          verticalArrangement={{ spacedBy: 4 }}
          modifiers={[fillMaxWidth(), padding(16, 8, 16, 8)]}>
          <Row modifiers={[fillMaxWidth()]}>
            <Text style={{ typography: 'bodyLarge' }} modifiers={[weight(1)]}>
              {row.description ? `${row.name}, ${row.description}` : row.name}
            </Text>
            <Text color={palette.onSurfaceVariant} style={{ typography: 'bodyMedium' }}>
              {row.usedText}
            </Text>
          </Row>
          {row.usedFraction !== null ? (
            <LinearProgressIndicator
              progress={Math.min(1, row.usedFraction)}
              color={
                row.level === 'danger'
                  ? palette.error
                  : row.level === 'caution'
                    ? theme.warning
                    : palette.primary
              }
              modifiers={[fillMaxWidth()]}
            />
          ) : null}
          {[row.endText, row.decoText, row.minimumText, row.switchText]
            .filter((line): line is string => line !== null)
            .map((line) => (
              <Text key={line} color={palette.onSurfaceVariant} style={{ typography: 'bodySmall' }}>
                {line}
              </Text>
            ))}
        </Column>
      ))}
      <M3ValueRow inline label={t('common.cns')} value={`${result.cns}%`} />
      <M3ValueRow inline label={t('common.otu')} value={String(result.otu)} />
    </M3Section>

    {view.plot && result.profile ? (
      <M3Section title={t('common.profile')} footer={view.interval ?? undefined}>
        <Column modifiers={[padding(16, 0, 16, 0)]}>
          <RNHostView matchContents>
            <View
              style={{ width: screen.chartWidth }}
              accessibilityLabel={t('toolsScreen.planProfile', { runtime: view.headline.runtime, depth: formatDepth(result.maxDepthMm, units) })}>
              {/* Keyed: its zoom is held in state, and must not outlive the time axis of an older plan. */}
              <ProfileChart
                key={result.runtimeSec}
                plot={view.plot}
                pi={result.profile}
                units={units}
                series={profileSeries}
                height={200}
              />
            </View>
          </RNHostView>
        </Column>
      </M3Section>
    ) : null}

    <M3Section>
      <M3ActionRow label={t('plannerScreen.fullNotes')} icon="doc.text" opens onPress={screen.openNotes} />
    </M3Section>
  </>
  );
}

export function PlanEnding({ screen }: Screen) {
  return (
    <M3Section footer={planDisclaimer()}>
      <M3ActionRow label={t('nav.plannerSettings')} icon="gearshape" opens onPress={screen.openSettings} />
      <M3ActionRow label={t('plannerScreen.startOver')} destructive onPress={screen.resetDraft} />
    </M3Section>
  );
}
