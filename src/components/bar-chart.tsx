// AI-generated (Claude)
// A plain bar chart, of figures that are worked out already (models/bar-chart.ts): what SSI
// knows of a dive site. The logbook's charts are stats-chart.tsx's.
//
// One series per chart, a count or a rate, so there is no legend and no categorical
// cycling: every bar wears the first categorical slot, and only the tapped bar
// changes colour. Skia draws the marks; the axis labels and the readout are
// React Native text on top of the canvas, the same split the profile chart
// uses, so they inherit the platform font and Dynamic Type.
//
// Interaction is the touch equivalent of a hover tooltip: a tap, or a drag sideways
// across the plot, selects the bar under the finger and its caption replaces the
// hint line above the chart. That caption is also the accessibility label, so
// the numbers are reachable without reading colour or geometry.
import { Canvas, Path, RoundedRect, Skia } from '@shopify/react-native-skia';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useChartColors } from '@/hooks/use-chart-colors';
import type { StatBar } from '@/models/bar-chart';
import { niceScale } from '@/models/stats-chart-layout';
import { decimals, t } from '@/i18n';

/** Around the bars. The room on the left is what the figures of the axis take. */
const PAD = { right: 6, top: 6, bottom: 18 };
const LABEL_HEIGHT = 16;
/** Surface gap between neighbouring bars, per the mark specs. */
const BAR_GAP = 2;
const BAR_RADIUS = 4;
/** Below this width an x label is dropped rather than allowed to collide. */
const MIN_LABEL_WIDTH = 26;

export type BarChartProps = {
  title: string;
  bars: StatBar[];
  /** Unit shown once beside the axis, e.g. "m" or "min". Bars carry bare numbers. */
  axisUnit?: string;
  height?: number;
  /** Shown instead of the chart when there is nothing to draw. */
  emptyText?: string;
  /** False for a rate rather than a count, so the axis may step by fractions. */
  integer?: boolean;
  /** Line above the chart until a bar is tapped. */
  hint?: string;
};

export function BarChart({
  title,
  bars,
  axisUnit,
  height = 160,
  emptyText = t('charts.noDivesMatch'),
  integer = true,
  hint = t('charts.tapBarCount'),
}: BarChartProps) {
  const colors = useChartColors();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);

  const axis = useMemo(
    () => niceScale(0, Math.max(0, ...bars.map((bar) => bar.value)), 5, integer),
    [bars, integer],
  );
  const chartWidth = Math.max(0, width - PAD.right);
  const chartHeight = Math.max(0, height - PAD.top - PAD.bottom);
  const slot = bars.length > 0 ? chartWidth / bars.length : 0;
  const barWidth = Math.max(1, slot - BAR_GAP);

  const grid = useMemo(() => {
    const path = Skia.PathBuilder.Make();
    for (const tick of axis.ticks) {
      const y = PAD.top + chartHeight - (tick / axis.max) * chartHeight;
      path.moveTo(0, y);
      path.lineTo(chartWidth, y);
    }
    return path.detach();
  }, [axis, chartHeight, chartWidth]);

  // Labels are thinned rather than rotated or shrunk: with a bar per month over
  // two years there is no width for all of them, and a skipped label is easier
  // to read than an overlapping one.
  const labelEvery = Math.max(1, Math.ceil(MIN_LABEL_WIDTH / Math.max(1, slot)));

  // A vertical drag is left to the page the chart stands on.
  const count = bars.length;
  const gesture = useMemo(() => {
    const select = (x: number) => {
      const index = Math.floor(x / slot);
      setSelected(index >= 0 && index < count ? index : null);
    };
    const tap = Gesture.Tap()
      .runOnJS(true)
      .onEnd((event, success) => {
        if (success) {
          select(event.x);
        }
      });
    const scrub = Gesture.Pan()
      .runOnJS(true)
      .activeOffsetX([-8, 8])
      .failOffsetY([-12, 12])
      .onUpdate((event) => select(event.x));
    return Gesture.Race(scrub, tap);
  }, [count, slot]);

  const caption = selected !== null && bars[selected] ? bars[selected].caption : '';

  return (
    <View style={styles.container}>
      <ThemedText type="smallBold">{title}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
        {caption || (bars.length > 0 ? hint : ' ')}
      </ThemedText>

      {bars.length === 0 ? (
        <View style={[styles.empty, { height }]}>
          <ThemedText type="small" themeColor="textSecondary">
            {emptyText}
          </ThemedText>
        </View>
      ) : (
        <View
          style={[styles.chart, { height }]}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`${title}. ${bars.map((bar) => bar.caption).join('. ')}`}>
          <View style={styles.yLabels}>
            {axis.ticks.map((tick) => (
              <ThemedText key={tick} type="small" themeColor="textSecondary" style={styles.label}>
                {decimals(tick.toFixed(axis.decimals))}
              </ThemedText>
            ))}
          </View>

          <GestureDetector gesture={gesture}>
            <View
              style={styles.plot}
              onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
              collapsable={false}>
              {/* Not before the width is known: Android now and then keeps the first drawing. */}
              {width > 0 ? (
                <Canvas style={StyleSheet.absoluteFill}>
                  <Path path={grid} style="stroke" strokeWidth={1} color={colors.grid} />
                  {bars.map((bar, index) => {
                    const barHeight = (bar.value / axis.max) * chartHeight;
                    if (barHeight <= 0) {
                      return null;
                    }
                    return (
                      <RoundedRect
                        key={bar.key}
                        x={index * slot + BAR_GAP / 2}
                        y={PAD.top + chartHeight - barHeight}
                        width={barWidth}
                        // Overdrawn by the radius so only the data end is rounded;
                        // the baseline end stays square on the axis.
                        height={barHeight + BAR_RADIUS}
                        r={BAR_RADIUS}
                        color={index === selected ? colors.barSelected : colors.bar}
                      />
                    );
                  })}
                </Canvas>
              ) : null}

              {bars.map((bar, index) =>
                index % labelEvery === 0 ? (
                  <ThemedText
                    key={bar.key}
                    type="small"
                    themeColor="textSecondary"
                    numberOfLines={1}
                    style={[
                      styles.label,
                      styles.xLabel,
                      { left: index * slot, width: slot * labelEvery },
                    ]}>
                    {bar.label}
                  </ThemedText>
                ) : null
              )}
            </View>
          </GestureDetector>

          {axisUnit ? (
            <ThemedText
              type="small"
              themeColor="textSecondary"
              style={[styles.label, styles.unit]}>
              {axisUnit}
            </ThemedText>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.half,
    marginTop: Spacing.four,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  chart: {
    flexDirection: 'row',
  },
  plot: {
    flex: 1,
  },
  label: {
    fontSize: 11,
    lineHeight: LABEL_HEIGHT,
  },
  // As wide as the widest of them. Each is centred on its grid line, so the column stands
  // out by half a label over the first line and under the last.
  yLabels: {
    flexDirection: 'column-reverse',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    minWidth: 28,
    paddingRight: 4,
    marginTop: PAD.top - LABEL_HEIGHT / 2,
    marginBottom: PAD.bottom - LABEL_HEIGHT / 2,
  },
  xLabel: {
    position: 'absolute',
    bottom: 0,
    textAlign: 'center',
  },
  unit: {
    position: 'absolute',
    left: 0,
    bottom: 0,
  },
});
