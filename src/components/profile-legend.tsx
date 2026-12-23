// AI-generated (Claude)
// What each curve of the profile is. Every series is named in text, never by colour alone -
// which is also the relief the light-mode aqua needs, being below 3:1 on white.
import { StyleSheet, Text, View } from 'react-native';

import type { ChartPalette } from '@/constants/chart-theme';
import { Spacing } from '@/constants/theme';
import { t } from '@/i18n';
import { shownCurves, type ProfilePlot, type ProfileSeries } from '@/models/profile-plot';
import type { Units } from '@/models/units';

export function ProfileLegend({
  plot,
  units,
  series,
  colors,
}: {
  plot: ProfilePlot;
  units: Units;
  series: ProfileSeries;
  colors: ChartPalette;
}) {
  const tints = {
    dcCeiling: colors.ceiling,
    ceiling: colors.calcCeiling,
    gfNow: colors.gfNow,
    gfSurface: colors.gfSurface,
  };
  const items: { color: string; label: string }[] = [
    { color: colors.depth, label: t('charts.profile.depthAxis', { unit: units.depth }) },
  ];
  if (plot.temperature.length > 1) {
    const label = t('charts.profile.temperatureAxis', { unit: units.temperature });
    items.push({ color: colors.temperature, label });
  }
  if (plot.pressures.length > 0) {
    const label = t('charts.profile.pressureAxis', { unit: units.pressure });
    items.push({ color: colors.pressure, label });
  }
  for (const { key, name } of shownCurves(plot, series)) {
    if (plot[key].length > 1) {
      items.push({ color: tints[key], label: name() });
    }
  }
  if (plot.events.length > 0) {
    items.push({ color: colors.event, label: t('profile.events') });
  }
  return (
    <View style={styles.legend}>
      {items.map(({ color, label }) => (
        <View key={label} style={styles.item}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <Text style={[styles.label, { color: colors.label }]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.three,
    marginTop: Spacing.two,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  label: {
    fontSize: 12,
  },
});
