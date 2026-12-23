// AI-generated (Claude)
// The curves of the profile diagram as Skia paths, in the order they are drawn.
//
// Which curves there are and what they are called is src/models/profile-plot.ts's; this
// says where each one lies and how it looks. The chart draws whatever is in the list.
import { Skia, type SkPath } from '@shopify/react-native-skia';

import type { ChartPalette } from '@/constants/chart-theme';
import { inUnit, type Units } from '@/models/units';
import {
  shownCurves,
  type OptionalCurve,
  type Point,
  type ProfilePlot,
  type ProfileSeries,
} from '@/models/profile-plot';
import { windowPoints } from '@/models/profile-axes';

/** Points drawn per series. Beyond this the curve is thinned, keeping extremes. */
const MAX_POINTS = 600;

/** Part of the chart's height, as fractions of it from the top. */
export type Band = { top: number; bottom: number };
/** The temperature series lives in the bottom band, out of the depth curve's way. */
export const TEMPERATURE_BAND: Band = { top: 0.72, bottom: 0.97 };
/** Tank pressure lives in the top band, where the depth curve rarely goes. */
export const PRESSURE_BAND: Band = { top: 0.03, bottom: 0.3 };
/**
 * The gradient factors take the middle, between the pressure and the
 * temperature band. They cross the depth curve there, which is why they are thin
 * strokes over its fill rather than another filled shape.
 */
const GF_BAND: Band = { top: 0.34, bottom: 0.66 };

export type ProfileLayer = {
  key: string;
  line: SkPath;
  color: string;
  /** Told from a curve near it without relying on the tint. */
  dash?: number[];
  /** Rounded joins and ends, for the one curve that fills the chart. */
  round?: boolean;
  /** Under the line. `fades` runs out towards the bottom of the chart. */
  fill?: { path: SkPath; color: string; fades?: boolean };
};

/** From the data to the canvas. */
export type ProfileScale = {
  x: (sec: number) => number;
  depth: (mm: number) => number;
  /** `t` runs from 0 at the bottom edge of the band to 1 at its top. */
  band: (t: number, band: Band) => number;
  surfaceY: number;
  bottomY: number;
};

type Y = (value: number) => number;

/**
 * One stroke per unbroken stretch. A value of 0 breaks it with `gaps`: the computer's
 * ceiling is 0 outside deco, and a stroke along the surface there would read as a ceiling
 * at the surface.
 */
function linePath(points: Point[], x: Y, y: Y, gaps = false): SkPath {
  const path = Skia.PathBuilder.Make();
  let drawing = false;
  for (const { sec, value } of points) {
    if (gaps && value <= 0) {
      drawing = false;
      continue;
    }
    if (drawing) {
      path.lineTo(x(sec), y(value));
    } else {
      path.moveTo(x(sec), y(value));
      drawing = true;
    }
  }
  return path.detach();
}

function areaPath(points: Point[], x: Y, y: Y, baselineY: number): SkPath {
  const path = Skia.PathBuilder.Make();
  path.moveTo(x(points[0].sec), baselineY);
  for (const { sec, value } of points) {
    path.lineTo(x(sec), y(value));
  }
  path.lineTo(x(points[points.length - 1].sec), baselineY);
  path.close();
  return path.detach();
}

export function buildProfileLayers({
  plot,
  units,
  series,
  from,
  to,
  scale,
  colors,
}: {
  plot: ProfilePlot;
  units: Units;
  series: ProfileSeries;
  from: number;
  to: number;
  scale: ProfileScale;
  colors: ChartPalette;
}): ProfileLayer[] {
  const { x, depth, band, surfaceY, bottomY } = scale;
  const visible = (points: readonly Point[]) => windowPoints(points, from, to, MAX_POINTS);
  const within =
    (min: number, max: number, where: Band): Y =>
    (value) =>
      band((value - min) / (max - min || 1), where);
  const gf = within(plot.gfRange.min, plot.gfRange.max, GF_BAND);

  // Each ceiling is drawn as the water column the diver may not ascend into: from the
  // surface down to the ceiling depth. The computer's in red, the core's calculation in
  // green and dashed, as desktop tells them apart.
  const looks: Record<OptionalCurve['key'], (points: Point[]) => Omit<ProfileLayer, 'key'>> = {
    dcCeiling: (points) => ({
      line: linePath(points, x, depth, true),
      color: colors.ceiling,
      fill: { path: areaPath(points, x, depth, surfaceY), color: colors.ceilingFill },
    }),
    ceiling: (points) => ({
      line: linePath(points, x, depth),
      color: colors.calcCeiling,
      dash: [6, 4],
      fill: { path: areaPath(points, x, depth, surfaceY), color: colors.calcCeilingFill },
    }),
    gfNow: (points) => ({ line: linePath(points, x, gf), color: colors.gfNow }),
    gfSurface: (points) => ({
      line: linePath(points, x, gf),
      color: colors.gfSurface,
      dash: [5, 4],
    }),
  };
  const optional = shownCurves(plot, series).flatMap(({ key }) => {
    const points = visible(plot[key]);
    return points.length > 1 ? [{ key, ...looks[key](points) }] : [];
  });
  const isCeiling = ({ key }: ProfileLayer) => key === 'dcCeiling' || key === 'ceiling';

  const depths = visible(plot.depth);
  const pressure = within(plot.pressureRange.min, plot.pressureRange.max, PRESSURE_BAND);
  const degrees = (mkelvin: number) => inUnit('temperature', mkelvin, units);
  const temperature = within(
    degrees(plot.temperatureRange.min),
    degrees(plot.temperatureRange.max),
    TEMPERATURE_BAND,
  );
  const temperatures = visible(plot.temperature);

  return [
    ...optional.filter(isCeiling),
    {
      key: 'depth',
      line: linePath(depths, x, depth),
      color: colors.depth,
      round: true,
      fill: { path: areaPath(depths, x, depth, bottomY), color: colors.depthFill, fades: true },
    },
    ...plot.pressures.flatMap(({ cylinder, points }) => {
      const shown = visible(points);
      return shown.length > 1
        ? [
            {
              key: `pressure-${cylinder}`,
              line: linePath(shown, x, pressure),
              color: colors.pressure,
            },
          ]
        : [];
    }),
    ...(temperatures.length > 1
      ? [
          {
            key: 'temperature',
            line: linePath(temperatures, x, (mkelvin) => temperature(degrees(mkelvin))),
            color: colors.temperature,
          },
        ]
      : []),
    ...optional.filter((layer) => !isCeiling(layer)),
  ];
}
