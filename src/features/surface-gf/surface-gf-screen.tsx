// AI-generated (Claude)
// The surface GF timeline: a form with the Skia chart in its first section. State:
// use-surface-gf-screen.ts; numbers and texts: src/models/surface-gf.ts; the series:
// `surfaceGf` in the core bindings.
import {
  ActionRow,
  ButtonsRow,
  HostedRow,
  MenuRow,
  NativeForm,
  NoteRow,
  ReadoutRow,
  Section,
  SegmentedRow,
  StepperRow,
  SwitchRow,
  ValueRow,
  WhenRow,
} from '@/components/native-rows';
import { StatusView } from '@/components/status-view';
import { SurfaceGfChart } from '@/components/surface-gf-chart';
import { t } from '@/i18n';
import { errorText } from '@/models/errors';
import { BELOW_THRESHOLDS, formatGf, PLANNED_ENTRY_PRESETS } from '@/models/surface-gf';
import { TIMELINE_SPANS } from '@/models/surface-gf-chart';
import { instantOf, wallClockOf } from '@/models/wall-clock';

import { PRESSURE_SOURCE_OPTIONS, useSurfaceGfScreen } from './use-surface-gf-screen';

export function SurfaceGfScreen() {
  const screen = useSurfaceGfScreen();
  const { timeline, surface, readout, window, planned, settings } = screen;

  if (surface.error) {
    return (
      <StatusView
        kind="error"
        title={t('surfaceGfScreen.unavailable')}
        description={errorText(surface.error)}
        systemImage="exclamationmark.triangle"
      />
    );
  }
  if (!timeline || !readout || !window) {
    return surface.isPending ? (
      <StatusView kind="loading" title={t('surfaceGfScreen.computing')} />
    ) : (
      <StatusView
        kind="empty"
        title={t('common.noDivesYet')}
        description={t('surfaceGfScreen.noDivesDetail')}
        systemImage="water.waves"
      />
    );
  }

  /** Above the diver's own limit, which the model would have kept them down for. */
  const toneOf = (gf: number | null) => (gf !== null && gf > surface.gfHigh ? 'caution' : undefined);

  return (
    <NativeForm>
      <Section
        footer={`${t('surfaceGfScreen.diveNumber', { number: timeline.diveNumber })} ${surface.ambient.label}.${timeline.residual ? ` ${t('surfaceGfScreen.residual')}` : ''}`}>
        <ReadoutRow
          value={readout.gfText}
          title={readout.whenText}
          detail={readout.phaseText}
          tone={toneOf(readout.gf)}
          spoken={readout.accessibilityLabel}
        />
        <HostedRow paneWidth={screen.paneWidth}>
          <SurfaceGfChart
            timeline={timeline}
            fromMs={window.fromMs}
            toMs={window.toMs}
            yMax={screen.yMax}
            nowMs={screen.asOf}
            cursorMs={screen.cursorMs}
            onCursorChange={screen.setCursor}
            plannedMs={settings.plannedEntryMs}
            gfHigh={surface.gfHigh}
            accessibilityLabel={`${t('surfaceGfScreen.overTime')} ${readout.accessibilityLabel}`}
          />
        </HostedRow>
        <SegmentedRow
          label={t('surfaceGfScreen.span')}
          labelHidden
          options={TIMELINE_SPANS}
          value={screen.span}
          onChange={screen.setSpan}
        />
        <WhenRow
          label={t('surfaceGfScreen.showTime')}
          dateLabel={t('surfaceGfScreen.showDay')}
          timeLabel={t('surfaceGfScreen.showTime')}
          value={wallClockOf(screen.cursorMs)}
          range={{ min: wallClockOf(timeline.startMs), max: wallClockOf(timeline.endMs) }}
          onChange={(when) => screen.setCursor(instantOf(when))}
        />
        {screen.cursorFollowsNow ? null : (
          <ActionRow
            label={t('surfaceGfScreen.backToNow')}
            icon="arrow.uturn.backward"
            onPress={screen.resetCursor}
          />
        )}
      </Section>

      {screen.pastSeries ? (
        <Section footer={t('surfaceGfScreen.cleanDetail')}>
          <ActionRow
            label={t('surfaceGfScreen.after30Min')}
            icon="clock.arrow.circlepath"
            onPress={() => screen.setAsOfOverride(screen.asOfDefault)}
          />
        </Section>
      ) : null}

      <Section title={t('surfaceGfScreen.nextEntryTitle')} footer={t('surfaceGfScreen.ambientFooter')}>
        {planned ? (
          <ValueRow
            prominent
            label={planned.whenText}
            value={formatGf(planned.gf)}
            tone={toneOf(planned.gf)}
          />
        ) : null}
        <WhenRow
          label={t('surfaceGfScreen.plannedEntry')}
          dateLabel={t('surfaceGfScreen.plannedDay')}
          timeLabel={t('surfaceGfScreen.plannedTime')}
          value={wallClockOf(settings.plannedEntryMs ?? screen.asOf)}
          onChange={(when) => screen.setPlannedEntry(instantOf(when))}
        />
        <ButtonsRow
          buttons={PLANNED_ENTRY_PRESETS.map(({ minutes, label }) => ({
            key: minutes,
            label,
            onPress: () => screen.applyPreset(minutes),
          }))}
        />
        {planned ? (
          <ActionRow
            label={t('surfaceGfScreen.clearPlannedEntry')}
            destructive
            onPress={() => screen.setPlannedEntry(null)}
          />
        ) : null}
      </Section>

      <Section title={t('surfaceGfScreen.whenBelow')}>
        <MenuRow
          label={t('surfaceGfScreen.atOrBelow')}
          value={screen.threshold}
          options={BELOW_THRESHOLDS.map((value) => ({ value, label: `${value} %` }))}
          onChange={screen.setThreshold}
        />
        <NoteRow text={screen.belowText ?? ''} />
      </Section>

      {/* The pressure has no history, so one has to do for the whole interval. */}
      <Section
        title={t('surfaceGfScreen.ambientPressure')}
        footer={t('surfaceGf.singlePressureNote')}>
        <SegmentedRow
          label={t('surfaceGfScreen.source')}
          labelHidden
          options={PRESSURE_SOURCE_OPTIONS}
          value={settings.pressureSource}
          onChange={screen.setPressureSource}
        />
        {settings.pressureSource === 'altitude' || surface.ambient.source !== 'barometer' ? (
          <StepperRow
            label={`${t('common.altitude')}  ${screen.altitudeText}`}
            value={screen.altitude}
            {...screen.altitudeRange}
            onChange={screen.setAltitude}
          />
        ) : null}
        <ValueRow inline label={t('surfaceGfScreen.inUse')} value={surface.ambient.label} />
        {surface.ambient.fallbackNote ? (
          <NoteRow small tone="caution" text={surface.ambient.fallbackNote} />
        ) : null}
      </Section>

      <Section title={t('surfaceGfScreen.testing')} footer={t('surfaceGfScreen.testingFooter')}>
        <MenuRow
          label={t('common.dive')}
          value={screen.referenceValue}
          options={screen.referenceOptions}
          onChange={screen.setReference}
        />
        <SwitchRow
          label={t('surfaceGfScreen.otherTime')}
          value={screen.asOfOverride !== null}
          onChange={(on) => screen.setAsOfOverride(on ? screen.asOfDefault : null)}
        />
        {screen.asOfOverride !== null ? (
          <WhenRow
            label={t('surfaceGfScreen.asOf')}
            dateLabel={t('surfaceGfScreen.asOfDay')}
            timeLabel={t('surfaceGfScreen.asOfTime')}
            value={wallClockOf(screen.asOfOverride)}
            onChange={(when) => screen.setAsOfOverride(instantOf(when))}
          />
        ) : null}
      </Section>

      <Section footer={t('surfaceGf.disclaimer')}>
        <NoteRow small tone="secondary" text={t('surfaceGf.explainer')} />
      </Section>
    </NativeForm>
  );
}
