// AI-generated (Claude)
// The dive profile diagram.
//
// Skia draws the marks; every number it draws comes from src/models/
// profile-plot.ts, which is where the series, the ticks and the scrubber
// readout are decided (and tested). Axis labels and the readout are React
// Native text on top of the canvas rather than Skia text, so they inherit the
// platform's font and Dynamic Type without shipping a font asset.
//
// Interaction: pinch zooms the time axis around the focal point, a two-finger
// drag pans it, a one-finger drag scrubs, and a double tap resets. The gesture
// callbacks run on the JS thread on purpose - a zoom rebuilds the drawn paths,
// which is a JS-side job, and the series are thinned to a few hundred points
// first (see windowPoints) so a rebuild per frame stays cheap.
import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  LinearGradient,
  Path,
  Skia,
  vec,
  type SkPath,
  type SkPathBuilder,
} from '@shopify/react-native-skia';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { SymbolView } from '@/components/symbol';
import { ChartColors } from '@/constants/chart-theme';
import { Spacing } from '@/constants/theme';
import type { PlotInfo, Units } from '@/models';
import { formatDuration, mmToFeet, mmToMeters } from '@/models';
import {
  DEFAULT_PROFILE_SERIES,
  depthTicks,
  nearestSampleIndex,
  pressureAxis,
  profileSummary,
  readoutAt,
  readoutLayout,
  temperatureAxis,
  temperatureValue,
  timeTicks,
  windowPoints,
  type Point,
  type ProfilePlot,
  type ProfileSeries,
} from '@/models/profile-plot';
import { t } from '@/i18n';

const PAD = { left: 34, top: 10, bottom: 20 };
/** Right padding: wider when the pressure or temperature band carries labels. */
const PAD_RIGHT = { plain: 10, axis: 34 };
/** Points drawn per series. Beyond this the curve is thinned, keeping extremes. */
const MAX_POINTS = 600;
/** The temperature series lives in the bottom band, out of the depth curve's way. */
const TEMPERATURE_BAND = { top: 0.72, bottom: 0.97 };
/** Tank pressure lives in the top band, where the depth curve rarely goes. */
const PRESSURE_BAND = { top: 0.03, bottom: 0.3 };
/**
 * The gradient factors take the middle, between the pressure and the
 * temperature band. They cross the depth curve there, which is why they are thin
 * strokes over its fill rather than another filled shape.
 */
const GF_BAND = { top: 0.34, bottom: 0.66 };
const MAX_ZOOM = 40;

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
  markers?: { filename: string; offsetSec: number; duration: number; onPress: () => void }[];
};

/** The visible slice of the time axis, in seconds. */
type TimeWindow = { from: number; to: number };

function clampWindow(view: TimeWindow, maxSec: number): TimeWindow {
  const minSpan = Math.max(30, maxSec / MAX_ZOOM);
  const span = Math.min(Math.max(view.to - view.from, minSpan), maxSec);
  const from = Math.min(Math.max(view.from, 0), Math.max(0, maxSec - span));
  return { from, to: from + span };
}

function lineBuilder(
  points: Point[],
  x: (sec: number) => number,
  y: (v: number) => number
): SkPathBuilder {
  const path = Skia.PathBuilder.Make();
  points.forEach((point, index) => {
    const px = x(point.sec);
    const py = y(point.value);
    if (index === 0) {
      path.moveTo(px, py);
    } else {
      path.lineTo(px, py);
    }
  });
  return path;
}

function buildLine(points: Point[], x: (sec: number) => number, y: (v: number) => number): SkPath {
  return lineBuilder(points, x, y).detach();
}

/**
 * A line only where the series is above zero, one stroke per stretch: the
 * computer's ceiling is 0 outside deco, and a stroke along the surface there
 * would read as a ceiling at the surface.
 */
function buildRuns(points: Point[], x: (sec: number) => number, y: (v: number) => number): SkPath {
  const path = Skia.PathBuilder.Make();
  let drawing = false;
  for (const point of points) {
    if (point.value <= 0) {
      drawing = false;
      continue;
    }
    if (drawing) {
      path.lineTo(x(point.sec), y(point.value));
    } else {
      path.moveTo(x(point.sec), y(point.value));
      drawing = true;
    }
  }
  return path.detach();
}

function buildArea(
  points: Point[],
  x: (sec: number) => number,
  y: (v: number) => number,
  baselineY: number
): SkPath {
  const path = lineBuilder(points, x, y);
  if (points.length > 0) {
    path.lineTo(x(points[points.length - 1].sec), baselineY);
    path.lineTo(x(points[0].sec), baselineY);
    path.close();
  }
  return path.detach();
}

export function ProfileChart({
  plot,
  pi,
  units,
  height = 260,
  series = DEFAULT_PROFILE_SERIES,
  markers = [],
}: ProfileChartProps) {
  const { showGfNow, showGfSurface, showDcCeiling, showCalcCeiling, threeMeterGrid } = series;
  const colors = ChartColors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [width, setWidth] = useState(0);
  const [view, setView] = useState<TimeWindow>({ from: 0, to: plot.maxSec });
  const [scrubSec, setScrubSec] = useState<number | null>(null);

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

  // The depth axis is rounded out to the next gridline so the deepest point is
  // not glued to the bottom edge.
  const depthAxisMax = useMemo(() => {
    const ticks = depthTicks(plot.maxDepthMm, units, undefined, threeMeterGrid);
    const step = ticks.length > 1 ? ticks[1].value - ticks[0].value : plot.maxDepthMm || 1;
    return Math.max(step, Math.ceil((plot.maxDepthMm || 1) / step) * step);
  }, [plot.maxDepthMm, threeMeterGrid, units]);

  const span = Math.max(1, view.to - view.from);
  const x = useCallback(
    (sec: number) => PAD.left + ((sec - view.from) / span) * chartWidth,
    [chartWidth, span, view.from]
  );
  const yDepth = useCallback(
    (mm: number) => PAD.top + (mm / depthAxisMax) * chartHeight,
    [chartHeight, depthAxisMax]
  );
  /** `t` runs from 0 at the bottom edge of the band to 1 at its top. */
  const bandPositionY = useCallback(
    (t: number, band: { top: number; bottom: number }) => {
      const top = PAD.top + band.top * chartHeight;
      const bottom = PAD.top + band.bottom * chartHeight;
      return bottom - t * (bottom - top);
    },
    [chartHeight]
  );
  const bandY = useCallback(
    (value: number, min: number, max: number, band: { top: number; bottom: number }) =>
      bandPositionY((value - min) / (max - min || 1), band),
    [bandPositionY]
  );

  const paths = useMemo(() => {
    if (chartWidth <= 0 || chartHeight <= 0 || plot.depth.length === 0) {
      return null;
    }
    const depthPoints = windowPoints(plot.depth, view.from, view.to, MAX_POINTS);
    const ceilingPoints = showCalcCeiling ? windowPoints(plot.ceiling, view.from, view.to, MAX_POINTS) : [];
    const dcCeilingPoints = showDcCeiling
      ? windowPoints(plot.dcCeiling, view.from, view.to, MAX_POINTS)
      : [];
    const temperaturePoints = windowPoints(plot.temperature, view.from, view.to, MAX_POINTS);

    const tempMin = temperatureValue(plot.temperatureRange.min, units);
    const tempMax = temperatureValue(plot.temperatureRange.max, units);

    const gfLine = (points: Point[], enabled: boolean): SkPath | null => {
      if (!enabled) {
        return null;
      }
      const windowed = windowPoints(points, view.from, view.to, MAX_POINTS);
      return windowed.length > 1
        ? buildLine(windowed, x, (percent) =>
            bandY(percent, plot.gfRange.min, plot.gfRange.max, GF_BAND)
          )
        : null;
    };

    return {
      depthArea: buildArea(depthPoints, x, yDepth, PAD.top + chartHeight),
      depthLine: buildLine(depthPoints, x, yDepth),
      // Each ceiling is drawn as the water column the diver may not ascend into:
      // from the surface down to the ceiling depth. The computer's in red, the
      // core's calculation in green and dashed, as desktop tells them apart.
      ceilingArea:
        ceilingPoints.length > 1 ? buildArea(ceilingPoints, x, yDepth, PAD.top) : null,
      ceilingLine: ceilingPoints.length > 1 ? buildLine(ceilingPoints, x, yDepth) : null,
      dcCeilingArea:
        dcCeilingPoints.length > 1 ? buildArea(dcCeilingPoints, x, yDepth, PAD.top) : null,
      dcCeilingLine: dcCeilingPoints.length > 1 ? buildRuns(dcCeilingPoints, x, yDepth) : null,
      gfNow: gfLine(plot.gfNow, showGfNow),
      gfSurface: gfLine(plot.gfSurface, showGfSurface),
      temperature:
        temperaturePoints.length > 1
          ? buildLine(temperaturePoints, x, (mkelvin) =>
              bandY(temperatureValue(mkelvin, units), tempMin, tempMax, TEMPERATURE_BAND)
            )
          : null,
      pressures: plot.pressures
        .map((series) => ({
          cylinder: series.cylinder,
          path: buildLine(
            windowPoints(series.points, view.from, view.to, MAX_POINTS),
            x,
            (mbar) =>
              bandY(mbar, plot.pressureRange.min, plot.pressureRange.max, PRESSURE_BAND)
          ),
        }))
        .filter((series) => series.path.countPoints() > 1),
    };
  }, [
    bandY,
    chartHeight,
    chartWidth,
    plot,
    showCalcCeiling,
    showDcCeiling,
    showGfNow,
    showGfSurface,
    units,
    view.from,
    view.to,
    x,
    yDepth,
  ]);

  const grid = useMemo(() => {
    const path = Skia.PathBuilder.Make();
    for (const tick of depthTicks(depthAxisMax, units, undefined, threeMeterGrid)) {
      const y = yDepth(tick.value);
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
  }, [chartHeight, chartWidth, depthAxisMax, plot.maxSec, threeMeterGrid, units, view, x, yDepth]);

  const visibleEvents = useMemo(
    () => plot.events.filter((event) => event.sec >= view.from && event.sec <= view.to),
    [plot.events, view.from, view.to]
  );

  const readout = scrubSec === null ? null : readoutAt(pi, scrubSec, units);

  // One view per field rather than one joined line: the row wraps, so a dive
  // carrying temperature, several cylinders, both gradient factors and a ceiling
  // reads in full instead of being clipped at the right edge. The fields are a
  // fixed set, each as wide as its longest value in this dive, and are laid
  // out even before scrubbing starts (invisibly, under the hint) - so neither
  // the readout nor the chart below it moves while the finger does.
  const readoutSlots = useMemo(
    () => readoutLayout(pi, units, series),
    [pi, series, units]
  );

  // --- Gestures ------------------------------------------------------------

  // Zooming keeps the second under the pinch's focal point where it is, which
  // is what makes a pinch feel attached to the curve rather than to the view.
  const zoomAround = useCallback(
    (factor: number, focalX: number) => {
      setView((current) => {
        const ratio = Math.min(Math.max((focalX - PAD.left) / Math.max(1, chartWidth), 0), 1);
        const currentSpan = current.to - current.from;
        const anchorSec = current.from + ratio * currentSpan;
        const nextSpan = currentSpan / factor;
        return clampWindow(
          { from: anchorSec - ratio * nextSpan, to: anchorSec + (1 - ratio) * nextSpan },
          plot.maxSec
        );
      });
    },
    [chartWidth, plot.maxSec]
  );

  const panBy = useCallback(
    (deltaX: number) => {
      setView((current) => {
        const seconds = (deltaX / Math.max(1, chartWidth)) * (current.to - current.from);
        return clampWindow({ from: current.from - seconds, to: current.to - seconds }, plot.maxSec);
      });
    },
    [chartWidth, plot.maxSec]
  );

  const scrubTo = useCallback(
    (px: number) => {
      const ratio = (px - PAD.left) / Math.max(1, chartWidth);
      const sec = view.from + Math.min(Math.max(ratio, 0), 1) * (view.to - view.from);
      setScrubSec(Math.round(sec));
    },
    [chartWidth, view.from, view.to]
  );

  // `onChange` hands over the per-frame delta, so no gesture state is kept
  // here: zoom takes scaleChange, pan takes changeX.
  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onChange((event) => zoomAround(event.scaleChange, event.focalX));

    const drag = Gesture.Pan()
      .runOnJS(true)
      .minPointers(2)
      .onChange((event) => panBy(event.changeX));

    const scrub = Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      // A drag up or down is the page scrolling, not the diver looking at a moment.
      .activeOffsetX([-8, 8])
      .failOffsetY([-8, 8])
      .onBegin((event) => scrubTo(event.x))
      .onUpdate((event) => scrubTo(event.x));

    const reset = Gesture.Tap()
      .runOnJS(true)
      .numberOfTaps(2)
      .onEnd(() => {
        setView({ from: 0, to: plot.maxSec });
        setScrubSec(null);
      });

    return Gesture.Simultaneous(pinch, drag, Gesture.Exclusive(reset, scrub));
  }, [panBy, plot.maxSec, scrubTo, zoomAround]);

  // --- Labels --------------------------------------------------------------

  const depthLabel = (mm: number) =>
    units.depth === 'ft' ? `${Math.round(mmToFeet(mm))}` : `${Math.round(mmToMeters(mm))}`;

  const zoomed = view.to - view.from < plot.maxSec - 1;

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
      <View style={styles.readoutRow}>
        {readoutSlots.map((slot) => (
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
            <Text style={[styles.readout, { color: colors.label }]}>
              {readout ? slot.read(readout) : ' '}
            </Text>
          </View>
        ))}
        {readout === null ? (
          <Text style={[styles.readout, styles.readoutHint, { color: colors.label }]}>
            {t('charts.profile.hint')}
          </Text>
        ) : null}
      </View>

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
          <Canvas style={StyleSheet.absoluteFill}>
            <Path path={grid} style="stroke" strokeWidth={1} color={colors.grid} />

            {paths?.dcCeilingArea ? (
              <Path path={paths.dcCeilingArea} style="fill" color={colors.ceilingFill} />
            ) : null}
            {paths?.dcCeilingLine ? (
              <Path
                path={paths.dcCeilingLine}
                style="stroke"
                strokeWidth={2}
                color={colors.ceiling}
              />
            ) : null}
            {paths?.ceilingArea ? (
              <Path path={paths.ceilingArea} style="fill" color={colors.calcCeilingFill} />
            ) : null}
            {paths?.ceilingLine ? (
              <Path
                path={paths.ceilingLine}
                style="stroke"
                strokeWidth={2}
                color={colors.calcCeiling}>
                <DashPathEffect intervals={[6, 4]} />
              </Path>
            ) : null}

            {paths ? (
              <Path path={paths.depthArea} style="fill">
                <LinearGradient
                  start={vec(0, PAD.top)}
                  end={vec(0, PAD.top + chartHeight)}
                  colors={[colors.depthFill, 'transparent']}
                />
              </Path>
            ) : null}
            {paths ? (
              <Path
                path={paths.depthLine}
                style="stroke"
                strokeWidth={2}
                strokeJoin="round"
                strokeCap="round"
                color={colors.depth}
              />
            ) : null}

            {paths?.pressures.map((series) => (
              <Path
                key={series.cylinder}
                path={series.path}
                style="stroke"
                strokeWidth={2}
                color={colors.pressure}
              />
            ))}

            {paths?.temperature ? (
              <Path
                path={paths.temperature}
                style="stroke"
                strokeWidth={2}
                color={colors.temperature}
              />
            ) : null}

            {paths?.gfNow ? (
              <Path path={paths.gfNow} style="stroke" strokeWidth={2} color={colors.gfNow} />
            ) : null}
            {/* Dashed, so it is told from gf at depth without relying on the tint. */}
            {paths?.gfSurface ? (
              <Path
                path={paths.gfSurface}
                style="stroke"
                strokeWidth={2}
                color={colors.gfSurface}>
                <DashPathEffect intervals={[5, 4]} />
              </Path>
            ) : null}

            <Group>
              {visibleEvents.map((event, index) => (
                <Circle
                  key={`${event.sec}-${index}`}
                  cx={x(event.sec)}
                  cy={yDepth(event.depthMm)}
                  r={4}
                  color={colors.event}
                />
              ))}
            </Group>

            {scrubSec !== null && readout ? (
              <Group>
                <Path
                  path={(() => {
                    const path = Skia.PathBuilder.Make();
                    path.moveTo(x(readout.sec), PAD.top);
                    path.lineTo(x(readout.sec), PAD.top + chartHeight);
                    return path.detach();
                  })()}
                  style="stroke"
                  strokeWidth={1}
                  color={colors.crosshair}
                />
                <Circle
                  cx={x(readout.sec)}
                  cy={yDepth(pi.entry[nearestSampleIndex(pi, readout.sec)]?.depthMm ?? 0)}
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
                { color: colors.label, top: yDepth(tick.value) - 7, left: 0, width: PAD.left - 4 },
              ]}>
              {depthLabel(tick.value)}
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
                  top: bandPositionY(label.position, label.band) - 7,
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
        <View style={{ height: 38 }}>
          {markers.map(({ filename, offsetSec, duration, onPress }) => {
            if (offsetSec > view.to || offsetSec + duration < view.from) return null;
            const left = x(Math.max(view.from, offsetSec));
            const right = x(Math.min(view.to, offsetSec + duration));
            const width = Math.max(18, right - left);
            return (
              <Pressable
                key={filename}
                onPress={onPress}
                accessibilityRole="button"
                accessibilityLabel={t('dive.media.marker', { time: formatDuration(offsetSec) })}
                style={{
                  position: 'absolute',
                  left: (left + right - width) / 2,
                  top: 0,
                  height: 38,
                  width,
                  justifyContent: 'center',
                }}>
                <View
                  style={{
                    height: 16,
                    borderRadius: 8,
                    backgroundColor: colors.depth,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  {duration > 0 ? (
                    <SymbolView name="play.fill" size={10} tintColor="white" />
                  ) : (
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: 'white' }} />
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={styles.legend}>
        <LegendItem
          color={colors.depth}
          textColor={colors.label}
          label={t('charts.profile.depthAxis', { unit: units.depth })}
        />
        {plot.temperature.length > 1 ? (
          <LegendItem
            color={colors.temperature}
            textColor={colors.label}
            label={t('charts.profile.temperatureAxis', { unit: units.temperature })}
          />
        ) : null}
        {plot.pressures.length > 0 ? (
          <LegendItem
            color={colors.pressure}
            textColor={colors.label}
            label={t('charts.profile.pressureAxis', { unit: units.pressure })}
          />
        ) : null}
        {showDcCeiling && plot.dcCeiling.length > 1 ? (
          <LegendItem color={colors.ceiling} textColor={colors.label} label={t('ui.computerCeiling')} />
        ) : null}
        {showCalcCeiling && plot.ceiling.length > 1 ? (
          <LegendItem color={colors.calcCeiling} textColor={colors.label} label={t('ui.calculatedCeiling')} />
        ) : null}
        {showGfNow && plot.gfNow.length > 1 ? (
          <LegendItem color={colors.gfNow} textColor={colors.label} label={t('ui.gfAtDepth')} />
        ) : null}
        {showGfSurface && plot.gfSurface.length > 1 ? (
          <LegendItem color={colors.gfSurface} textColor={colors.label} label={t('ui.surfaceGf')} />
        ) : null}
        {plot.events.length > 0 ? (
          <LegendItem color={colors.event} textColor={colors.label} label={t('ui.events')} />
        ) : null}
      </View>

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

// Every series is named in text, never by colour alone - which is also the
// relief the light-mode aqua needs, being below 3:1 on white.
function LegendItem({
  color,
  textColor,
  label,
}: {
  color: string;
  textColor: string;
  label: string;
}) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={[styles.legendLabel, { color: textColor }]}>{label}</Text>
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
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.three,
    marginTop: Spacing.two,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendLabel: {
    fontSize: 12,
  },
  footnote: {
    marginTop: Spacing.one,
    fontSize: 11,
  },
});
