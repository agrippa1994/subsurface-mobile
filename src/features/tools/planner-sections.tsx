// AI-generated (Claude)
// The sections of the planner.
import { View } from 'react-native';

import {
  ActionRow,
  GaugeRow,
  HostedRow,
  MenuRow,
  NoticeRow,
  Section,
  SegmentedRow,
  StepperRow,
  SwitchRow,
  ValueRow,
  WhenRow,
} from '@/components/native-rows';
import { ProfileChart } from '@/components/profile-chart';
import { t } from '@/i18n';
import { PlanDecoMode } from '@/models';
import { formatMinutes } from '@/models/duration';
import { gasName, mixOf } from '@/models/gas';
import {
  cylinderSummary,
  DIVE_MODE_OPTIONS,
  planDisclaimer,
  SETPOINT_RANGE,
  TIME_RANGE,
  WATER_OPTIONS,
  type PlanSegmentDraft,
} from '@/models/planner';
import { DECO_MODE_OPTIONS } from '@/models/planner-settings';
import { formatDepth } from '@/models/units';
import { useProfileSeries } from '@/queries/settings';

import type { PlannerScreenState } from './use-planner-screen';

type Screen = { screen: PlannerScreenState };

/** Why there is no plan, or what is wrong with it. */
export function PlanWarnings({ screen: { outcome, view } }: Screen) {
  return (
    <>
      {outcome.kind !== 'planned' ? (
        <Section title={t('plannerScreen.noPlan')}>
          <NoticeRow tone="danger" text={outcome.message} />
        </Section>
      ) : null}
      {view && view.warnings.length > 0 ? (
        <Section title={t('toolsScreen.warnings', { count: view.warnings.length })}>
          {view.warnings.map((warning) => (
            <NoticeRow key={warning.text} tone={warning.level} text={warning.text} />
          ))}
        </Section>
      ) : null}
    </>
  );
}

/** What the time of a level covers, which is not the same for the first one. */
function timeNote(index: number, dropStone: boolean): string {
  if (index > 0) {
    return t('toolsScreen.includesTravel');
  }
  return dropStone ? t('toolsScreen.includesDescent') : t('toolsScreen.wholeTime');
}

function Level({ screen, segment, index }: Screen & { segment: PlanSegmentDraft; index: number }) {
  const { draft, planner } = screen;
  const cylinder = draft.cylinders.find((c) => c.key === segment.cylinderKey);
  const setpointMbar = segment.setpointMbar || planner.defaultSetpointMbar;
  const several = draft.segments.length > 1;
  return (
    <Section
      title={several ? t('toolsScreen.levelNumber', { number: index + 1 }) : t('toolsScreen.level')}
      footer={timeNote(index, planner.dropStone)}>
      <StepperRow
        label={`${t('units.quantity.depth')}  ${screen.depthOf(segment)} ${screen.depthUnit}`}
        value={screen.depthOf(segment)}
        {...screen.depthRange}
        onChange={(value) => screen.setDepth(segment.key, value)}
      />
      <StepperRow
        label={`${t('toolsScreen.time')}  ${segment.minutes} min`}
        value={segment.minutes}
        {...TIME_RANGE}
        onChange={(value) => screen.setMinutes(segment.key, value)}
      />
      {draft.cylinders.length > 1 ? (
        <MenuRow
          label={t('toolsScreen.gas')}
          value={segment.cylinderKey}
          options={draft.cylinders.map((option) => ({
            value: option.key,
            label: gasName(mixOf(option.o2Percent, option.hePercent)),
          }))}
          onChange={(value) => screen.setSegmentGas(segment.key, value)}
        />
      ) : null}
      {screen.isCcr && screen.isDiluent(cylinder) ? (
        <StepperRow
          label={`${t('toolsScreen.setpoint')}  ${(setpointMbar / 1000).toFixed(2)} bar`}
          value={setpointMbar}
          {...SETPOINT_RANGE}
          onChange={(value) => screen.setSetpoint(segment.key, value)}
        />
      ) : null}
      {screen.isPscr ? (
        <SwitchRow
          label={t('plannerScreen.onTheLoop')}
          value={segment.onLoop}
          onChange={(value) => screen.setOnLoop(segment.key, value)}
        />
      ) : null}
      {several ? (
        <ActionRow
          label={t('plannerScreen.removeLevel')}
          destructive
          onPress={() => screen.removeLevel(segment.key)}
        />
      ) : null}
    </Section>
  );
}

/** The dive as the diver plans it: its levels, cylinders and circumstances. */
export function PlanInputs({ screen }: Screen) {
  const { draft, units, planner } = screen;
  return (
    <>
      {draft.segments.map((segment, index) => (
        <Level key={segment.key} screen={screen} segment={segment} index={index} />
      ))}

      <Section>
        <ActionRow label={t('plannerScreen.addLevel')} icon="plus" onPress={screen.addLevel} />
      </Section>

      <Section title={t('common.cylinders')}>
        {draft.cylinders.map((cylinder) => (
          <ActionRow
            key={cylinder.key}
            label={gasName(mixOf(cylinder.o2Percent, cylinder.hePercent))}
            detail={cylinderSummary(cylinder, units)}
            opens
            onPress={() => screen.openCylinder(cylinder.key)}
          />
        ))}
        <ActionRow label={t('common.addCylinder')} icon="plus" onPress={screen.addCylinderAndOpen} />
      </Section>

      <Section title={t('common.dive')}>
        <WhenRow
          label={t('plannerScreen.start')}
          dateLabel={t('toolsScreen.startDate')}
          timeLabel={t('toolsScreen.startTime')}
          value={draft.when}
          onChange={(when) => screen.setDraft((d) => ({ ...d, when }))}
        />
        <MenuRow
          label={t('plannerScreen.decoModel')}
          value={planner.decoMode}
          options={DECO_MODE_OPTIONS}
          onChange={(decoMode) => screen.setPlanner({ decoMode })}
        />
        <MenuRow
          label={t('plannerScreen.diveMode')}
          value={draft.diveMode}
          options={DIVE_MODE_OPTIONS}
          onChange={screen.setMode}
        />
        {(screen.isCcr || screen.isPscr) && planner.decoMode !== PlanDecoMode.Recreational ? (
          <SwitchRow
            label={t('plannerScreen.bailout')}
            value={planner.doBailout}
            onChange={(doBailout) => screen.setPlanner({ doBailout })}
          />
        ) : null}
        <SegmentedRow
          label={t('common.water')}
          options={WATER_OPTIONS}
          value={draft.water}
          onChange={(water) => screen.setDraft((d) => ({ ...d, water }))}
        />
      </Section>
    </>
  );
}

/** What comes of it. Nothing while there is no plan. */
export function PlanResults({ screen }: Screen) {
  const { units, view, result } = screen;
  // The plan's profile draws what every dive profile does (Settings, Profile).
  const profileSeries = useProfileSeries();
  if (!view || !result) {
    return null;
  }
  return (
    <>
      {view.stops.length > 0 ? (
        <Section title={t('plannerScreen.stops')}>
          {view.stops.map((stop) => (
            <ValueRow
              key={`${stop.depthMm}-${stop.endSec}`}
              inline
              label={t('toolsScreen.stopOn', {
                depth: formatDepth(stop.depthMm, units),
                gas: stop.gas,
              })}
              value={formatMinutes(stop.durationSec)}
            />
          ))}
        </Section>
      ) : null}

      <Section
        title={t('toolsScreen.gas')}
        footer={screen.isCcr ? t('toolsScreen.closedLoop') : undefined}>
        {view.gasRows.map((row) => (
          <GaugeRow
            key={row.key}
            label={row.description ? `${row.name}, ${row.description}` : row.name}
            value={row.usedText}
            fraction={row.usedFraction}
            tone={row.level === 'ok' ? undefined : row.level}
            lines={[row.endText, row.decoText, row.minimumText, row.switchText].filter(
              (line) => line !== null,
            )}
          />
        ))}
        <ValueRow inline label={t('common.cns')} value={`${result.cns}%`} />
        <ValueRow inline label={t('common.otu')} value={String(result.otu)} />
      </Section>

      {view.plot && result.profile ? (
        <Section title={t('common.profile')} footer={view.interval}>
          <HostedRow paneWidth={screen.paneWidth}>
            <View
              accessibilityLabel={t('toolsScreen.planProfile', {
                runtime: view.headline.runtime,
                depth: formatDepth(result.maxDepthMm, units),
              })}>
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
          </HostedRow>
        </Section>
      ) : null}

      <Section>
        <ActionRow
          label={t('plannerScreen.fullNotes')}
          icon="doc.text"
          opens
          onPress={screen.openNotes}
        />
      </Section>
    </>
  );
}

export function PlanEnding({ screen }: Screen) {
  return (
    <Section footer={planDisclaimer()}>
      <ActionRow label={t('nav.plannerSettings')} icon="gearshape" opens onPress={screen.openSettings} />
      <ActionRow label={t('plannerScreen.startOver')} destructive onPress={screen.resetDraft} />
    </Section>
  );
}
