// AI-generated (Claude)
// The dive profile diagram.
//
// Skia draws the marks; every number it draws comes from src/models/
// profile-plot.ts, which is where the series, the ticks and the scrubber
// readout are decided (and tested), and the curves from profile-layers.ts. Axis labels and
// the readout are React Native text on top of the canvas rather than Skia text, so they
// inherit the platform's font and Dynamic Type without shipping a font asset.
//
// Interaction is use-profile-viewport.ts's: zoom, pan and scrub.
import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Line,
  LinearGradient,
  Path,
  Skia,
  vec,
} from '@shopify/react-native-skia';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';

import {
  buildProfileLayers,
  PRESSURE_BAND,
  TEMPERATURE_BAND,
  type Band,
} from '@/components/profile-layers';
import { ProfileLegend } from '@/components/profile-legend';
import { ProfileMarkers, type ProfileMarker } from '@/components/profile-markers';
import { Spacing } from '@/constants/theme';
import { useChartColors } from '@/hooks/use-chart-colors';
import { useProfileViewport } from '@/hooks/use-profile-viewport';
import type { PlotInfo, Units } from '@/models';
import { inUnit } from '@/models';
import {
  DEFAULT_PROFILE_SERIES,
  profileSummary,
  type ProfilePlot,
  type ProfileSeries,
} from '@/models/profile-plot';
import { depthTicks, pressureAxis, temperatureAxis, timeTicks } from '@/models/profile-axes';
import {
  nearestSampleIndex,
  readoutAt,
  readoutLayout,
  type ProfileReadout,
} from '@/models/profile-readout';
import { formatDuration } from '@/models/duration';
import { t } from '@/i18n';

const PAD = { left: 34, top: 10, bottom: 20 };
/** Right padding: wider when the pressure or temperature band carries labels. */
const PAD_RIGHT = { plain: 10, axis: 34 };

export type ProfileChartProps = {
  plot: ProfilePlot;
  /** The same plot_info the plot was built from; the scrubber reads it. */
  pi: PlotInfo;
  units: Units;
  height?: number;
  /**
   * Which series to draw, from Settings (useProfileSeries). The core's defaults
   * when left out: the computer's ceiling on, the rest off.
   */
  series?: ProfileSeries;
  markers?: ProfileMarker[];
};

export function ProfileChart({
  plot,
  pi,
  units,
  height = 260,
  series = DEFAULT_PROFILE_SERIES,
  markers = [],
}: ProfileChartProps) {
  const { threeMeterGrid } = series;
  const colors = useChartColors();
  const [width, setWidth] = useState(0);

  // The pressure and temperature bands are labelled at their edges on the right,
  // in the colour of their curve.
  const rightAxis = useMemo(
    () =>
      [
        {
          key: 'pressure',
          band: PRESSURE_BAND,
          color: colors.pressure,
          labels: pressureAxis(plot, units),
        },
        {
          key: 'temperature',
          band: TEMPERATURE_BAND,
          color: colors.temperature,
          labels: temperatureAxis(plot, units),
        },
      ].flatMap(({ labels, ...axis }) => labels.map((label) => ({ ...label, ...axis }))),
    [colors.pressure, colors.temperature, plot, units]
  );
  const padRight = rightAxis.length > 0 ? PAD_RIGHT.axis : PAD_RIGHT.plain;

  const chartWidth = Math.max(0, width - PAD.left - padRight);
  const chartHeight = Math.max(0, height - PAD.top - PAD.bottom);
  const { view, zoomed, scrubSec, gesture } = useProfileViewport(plot.maxSec, PAD.left, chartWidth);

  // The depth axis is rounded out to the next gridline so the deepest point is
  // not glued to the bottom edge.
  const depthAxisMax = useMemo(() => {
    const ticks = depthTicks(plot.maxDepthMm, units, undefined, threeMeterGrid);
    const step = ticks.length > 1 ? ticks[1].value - ticks[0].value : plot.maxDepthMm || 1;
    return Math.max(step, Math.ceil((plot.maxDepthMm || 1) / step) * step);
  }, [plot.maxDepthMm, threeMeterGrid, units]);

  const scale = useMemo(() => {
    const span = Math.max(1, view.to - view.from);
    return {
      x: (sec: number) => PAD.left + ((sec - view.from) / span) * chartWidth,
      depth: (mm: number) => PAD.top + (mm / depthAxisMax) * chartHeight,
      band: (position: number, band: Band) =>
        PAD.top + (band.bottom - position * (band.bottom - band.top)) * chartHeight,
      surfaceY: PAD.top,
      bottomY: PAD.top + chartHeight,
    };
  }, [chartHeight, chartWidth, depthAxisMax, view.from, view.to]);
  const { x } = scale;

  const layers = useMemo(
    () =>
      chartWidth > 0 && chartHeight > 0 && plot.depth.length > 0
        ? buildProfileLayers({ plot, units, series, from: view.from, to: view.to, scale, colors })
        : [],
    [chartHeight, chartWidth, colors, plot, scale, series, units, view.from, view.to],
  );

  const grid = useMemo(() => {
    const path = Skia.PathBuilder.Make();
    for (const tick of depthTicks(depthAxisMax, units, undefined, threeMeterGrid)) {
      const y = scale.depth(tick.value);
      path.moveTo(PAD.left, y);
      path.lineTo(PAD.left + chartWidth, y);
    }
    for (const tick of timeTicks(plot.maxSec)) {
      if (tick.value < view.from || tick.value > view.to) {
        continue;
      }
      path.moveTo(x(tick.value), PAD.top);
      path.lineTo(x(tick.value), PAD.top + chartHeight);
    }
    return path.detach();
  }, [chartHeight, chartWidth, depthAxisMax, plot.maxSec, scale, threeMeterGrid, units, view, x]);

  const visibleEvents = useMemo(
    () => plot.events.filter((event) => event.sec >= view.from && event.sec <= view.to),
    [plot.events, view.from, view.to]
  );

  const readout = scrubSec === null ? null : readoutAt(pi, scrubSec, units);

  if (plot.depth.length === 0) {
    return (
      <View style={[styles.empty, { height }]}>
        <Text style={[styles.emptyText, { color: colors.label }]}>
          {t('charts.profile.noSamples')}
        </Text>
      </View>
    );
  }

  return (
    <View>
      <Readout pi={pi} units={units} series={series} readout={readout} color={colors.label} />

      <GestureDetector gesture={gesture}>
        <View
          style={{ height }}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          collapsable={false}
          // One element to VoiceOver rather than a canvas plus a scatter of axis
          // labels: the label describes the shape of the dive, since neither the
          // curve nor the scrubber gesture is reachable without a pointer.
          accessible
          accessibilityRole="image"
          accessibilityLabel={profileSummary(plot, units, series)}>
          {/* One for light and one for dark: a canvas that is out of sight when the system
              changes between them keeps its old picture. */}
          <Canvas key={colors.grid} style={StyleSheet.absoluteFill}>
            <Path path={grid} style="stroke" strokeWidth={1} color={colors.grid} />

            {layers.map(({ key, line, color, dash, round, fill }) => (
              <Group key={key}>
                {fill ? (
                  <Path path={fill.path} style="fill" color={fill.color}>
                    {fill.fades ? (
                      <LinearGradient
                        start={vec(0, scale.surfaceY)}
                        end={vec(0, scale.bottomY)}
                        colors={[fill.color, 'transparent']}
                      />
                    ) : null}
                  </Path>
                ) : null}
                <Path
                  path={line}
                  style="stroke"
                  strokeWidth={2}
                  strokeJoin={round ? 'round' : 'miter'}
                  strokeCap={round ? 'round' : 'butt'}
                  color={color}>
                  {dash ? <DashPathEffect intervals={dash} /> : null}
                </Path>
              </Group>
            ))}

            <Group>
              {visibleEvents.map((event, index) => (
                <Circle
                  key={`${event.sec}-${index}`}
                  cx={x(event.sec)}
                  cy={scale.depth(event.depthMm)}
                  r={4}
                  color={colors.event}
                />
              ))}
            </Group>

            {readout ? (
              <Group>
                <Line
                  p1={vec(x(readout.sec), scale.surfaceY)}
                  p2={vec(x(readout.sec), scale.bottomY)}
                  strokeWidth={1}
                  color={colors.crosshair}
                />
                <Circle
                  cx={x(readout.sec)}
                  cy={scale.depth(pi.entry[nearestSampleIndex(pi, readout.sec)]?.depthMm ?? 0)}
                  r={4}
                  color={colors.depth}
                />
              </Group>
            ) : null}
          </Canvas>

          {depthTicks(depthAxisMax, units, undefined, threeMeterGrid).map((tick) => (
            <Text
              key={`depth-${tick.value}`}
              style={[
                styles.axisLabel,
                { color: colors.label, top: scale.depth(tick.value) - 7, left: 0, width: PAD.left - 4 },
              ]}>
              {Math.round(inUnit('depth', tick.value, units))}
            </Text>
          ))}

          {rightAxis.map((label) => (
            <Text
              key={`${label.key}-${label.position}`}
              style={[
                styles.axisLabel,
                styles.rightAxisLabel,
                {
                  color: label.color,
                  top: scale.band(label.position, label.band) - 7,
                  left: PAD.left + chartWidth + 4,
                  width: padRight - 4,
                },
              ]}>
              {label.label}
            </Text>
          ))}

          {timeTicks(plot.maxSec)
            .filter((tick) => tick.value >= view.from && tick.value <= view.to)
            .map((tick) => (
              <Text
                key={`time-${tick.value}`}
                style={[
                  styles.axisLabel,
                  styles.timeLabel,
                  { color: colors.label, left: x(tick.value) - 16, top: height - PAD.bottom + 2 },
                ]}>
                {tick.label}
              </Text>
            ))}
        </View>
      </GestureDetector>
      {markers.length > 0 && (
        <ProfileMarkers markers={markers} view={view} x={x} color={colors.depth} />
      )}

      <ProfileLegend plot={plot} units={units} series={series} colors={colors} />

      {plot.surfaceIntervalSec !== null ? (
        <Text style={[styles.footnote, { color: colors.label }]}>
          {t('charts.profile.residualNote', { interval: formatDuration(plot.surfaceIntervalSec) })}
        </Text>
      ) : null}
      <Text style={[styles.footnote, { color: colors.label }]}>
        {zoomed
          ? t('charts.profile.showing', { from: formatDuration(view.from), to: formatDuration(view.to) })
          : t('charts.profile.timeAxis', { total: formatDuration(plot.maxSec) })}
      </Text>
    </View>
  );
}

/**
 * The figures of the moment the finger is on.
 *
 * One view per field rather than one joined line: the row wraps, so a dive
 * carrying temperature, several cylinders, both gradient factors and a ceiling
 * reads in full instead of being clipped at the right edge. The fields are a
 * fixed set, each as wide as its longest value in this dive, and are laid
 * out even before scrubbing starts (invisibly, under the hint) - so neither
 * the readout nor the chart below it moves while the finger does.
 */
function Readout({
  pi,
  units,
  series,
  readout,
  color,
}: {
  pi: PlotInfo;
  units: Units;
  series: ProfileSeries;
  readout: ProfileReadout | null;
  color: string;
}) {
  const slots = useMemo(() => readoutLayout(pi, units, series), [pi, series, units]);
  return (
    <View style={styles.readoutRow}>
      {slots.map((slot) => (
        <View key={slot.key}>
          {/* Zero-height copies of the widest values: they size the slot. */}
          {slot.widest.map((widest) => (
            <Text
              key={widest}
              style={[styles.readout, styles.readoutSizer]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              {widest}
            </Text>
          ))}
          <Text style={[styles.readout, { color }]}>{readout ? slot.read(readout) : ' '}</Text>
        </View>
      ))}
      {readout === null ? (
        <Text style={[styles.readout, styles.readoutHint, { color }]}>
          {t('charts.profile.hint')}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 14,
  },
  readoutRow: {
    minHeight: 20,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: Spacing.three,
  },
  readout: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  readoutSizer: {
    height: 0,
    opacity: 0,
  },
  readoutHint: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  axisLabel: {
    position: 'absolute',
    fontSize: 10,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  rightAxisLabel: {
    textAlign: 'left',
  },
  timeLabel: {
    width: 32,
    textAlign: 'center',
  },
  footnote: {
    marginTop: Spacing.one,
    fontSize: 11,
  },
});
