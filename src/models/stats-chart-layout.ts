// AI-generated (Claude)
// Geometry of a statistics chart: where marks and labels go for a given size, and
// what is under a finger. Pure, so that label collisions and hit testing are tested
// without a canvas. The Skia side only draws what comes out of here.
//
// Marks are grouped per series as flat arrays, and the canvas draws each series as
// one path: a monthly chart over twenty years is 240 rectangles, and a React element
// for each is what would make it stutter.

import { monthYear } from './stats-chart-words';
import type { ChartSelection } from './stats-chart-readout';
import type {
  StatsBin,
  StatsBoxes,
  StatsChart,
  StatsCountAxis,
  StatsCounts,
  StatsDots,
  StatsPie,
  StatsScatter,
  StatsSegment,
  StatsSegments,
  StatsValueAxis,
  StatsValues,
} from './index';
import { decimals } from '@/i18n';

export type Plot = { left: number; top: number; width: number; height: number };

export type TickLabel = { at: number; text: string };

export type BarMark = {
  x: number;
  y: number;
  width: number;
  height: number;
  item: number;
  series: number;
  /** Round the end away from the baseline; only the top of a stack has one. */
  rounded: boolean;
};

export type BoxMark = {
  item: number;
  center: number;
  width: number;
  top: number;
  bottom: number;
  median: number;
  whiskerTop: number;
  whiskerBottom: number;
};

export type PieMark = {
  item: number;
  /** Radians clockwise from twelve o'clock. */
  from: number;
  to: number;
};

export type QuartileMark = { item: number; x: number; width: number; ys: number[] };

export type ChartScene = {
  chart: StatsChart;
  plot: Plot;
  xLabels: TickLabel[];
  /** Whether xLabels sit on a tick (a histogram's bounds) or under a slot. */
  yLabels: TickLabel[];
  yGrid: number[];
  bars: BarMark[][];
  boxes: BoxMark[];
  pie: { cx: number; cy: number; r: number; slices: PieMark[] } | null;
  points: { x: number; y: number }[];
  line: { x1: number; y1: number; x2: number; y2: number } | null;
  band: { x: number; low: number; high: number }[];
  quartiles: QuartileMark[];
  meanX: number | null;
  medianX: number | null;
  /** Largest number of bars of a series: the labels above bars only fit up to a point. */
  barWidth: number;
};

// The top has room for the figure of a column that reaches it.
const PAD = { top: 18, right: 12, bottomLabels: 26, bottomTitle: 18 };
/** Roughly one digit at the 11 pt the axis labels are set in. */
const CHAR_WIDTH = 6.1;
const MIN_LABEL_GAP = 8;

/** Least distance, in points, within which a tap belongs to a dot. */
export const DOT_HIT_RADIUS = 28;

// --- Axes ------------------------------------------------------------------------

export type AxisScale = { min: number; max: number; ticks: number[]; decimals: number };

/**
 * A round scale that holds [low, high], with at most `maxTicks` steps. The bounds only
 * move outwards: a bar never pokes out, and a scale that starts at zero stays there.
 */
export function niceScale(low: number, high: number, maxTicks = 5, integer = false): AxisScale {
  if (!Number.isFinite(low) || !Number.isFinite(high)) {
    return { min: 0, max: 1, ticks: [0, 1], decimals: 0 };
  }
  if (low === high) {
    const pad = low === 0 ? 1 : Math.abs(low) * 0.1;
    return niceScale(low === 0 ? 0 : low - pad, high + pad, maxTicks, integer);
  }
  const raw = (high - low) / Math.max(1, maxTicks - 1);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const candidates = [1, 2, 2.5, 5, 10].map((m) => m * magnitude);
  const nice = candidates.find((step) => step >= raw) ?? magnitude * 10;
  const step = integer ? Math.max(1, Math.ceil(nice)) : nice;
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9) + (step / 10 ** Math.floor(Math.log10(step)) === 2.5 ? 1 : 0));
  const round = (value: number) => Number(value.toFixed(Math.min(decimals + 1, 8)));
  const min = round(Math.floor(low / step + 1e-9) * step);
  const max = round(Math.ceil(high / step - 1e-9) * step);
  const ticks: number[] = [];
  for (let i = 0; min + i * step <= max + step / 2; i += 1) {
    ticks.push(round(min + i * step));
  }
  return { min, max, ticks, decimals };
}

function estimateWidth(text: string): number {
  return text.length * CHAR_WIDTH;
}

/**
 * Takes every n-th label, n as low as keeps neighbours from touching: thinning rather
 * than rotating, since a skipped label reads better than a slanted one, and it is what
 * the desktop's axis does.
 */
export function thinLabels(labels: TickLabel[]): TickLabel[] {
  if (labels.length <= 1) {
    return labels;
  }
  const widths = labels.map((label) => estimateWidth(label.text));
  const spacing = Math.abs(labels[labels.length - 1].at - labels[0].at) / (labels.length - 1);
  // Each is centred on its place. So a long one ("Offener Kreislauf") leaves its short
  // neighbours standing where the widest alone would not fit twice.
  const collide = (every: number) => {
    for (let i = every; i < labels.length; i += every) {
      if ((widths[i - every] + widths[i]) / 2 + MIN_LABEL_GAP > spacing * every) {
        return true;
      }
    }
    return false;
  };
  let every = 1;
  while (collide(every)) {
    every += 1;
  }
  return labels.filter((_, index) => index % every === 0);
}

/** Thinning for a histogram: its preferred ticks (a date axis' years) go first. */
function thinHistogramLabels(items: readonly StatsBin[], at: (value: number) => number): TickLabel[] {
  const all = items.map((item) => ({ at: at(item.from), text: item.tick ?? '', prefer: item.prefer ?? true }));
  const preferred = all.filter((label) => label.prefer);
  const thinnedPreferred = thinLabels(preferred.length > 0 ? preferred : all);
  if (preferred.length > 0 && preferred.length < all.length && thinnedPreferred.length === preferred.length) {
    // Room for every preferred tick; try the others between them only if all fit.
    const thinnedAll = thinLabels(all);
    if (thinnedAll.length === all.length) {
      return thinnedAll;
    }
  }
  return thinnedPreferred;
}

function yearOrMonthLabels(min: number, max: number, at: (value: number) => number): TickLabel[] {
  const span = max - min;
  const out: TickLabel[] = [];
  if (span >= 365 * 2) {
    const first = monthYear(min).year + 1;
    const last = monthYear(max).year;
    for (let year = first; year <= last; year += 1) {
      out.push({ at: at(Date.UTC(year, 0, 1) / 86400000), text: String(year) });
    }
    return out.length > 0 ? thinLabels(out) : [{ at: at(min), text: String(monthYear(min).year) }];
  }
  const start = new Date(min * 86400000);
  for (
    let date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    date.getTime() / 86400000 <= max;
    date = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1))
  ) {
    const days = date.getTime() / 86400000;
    const { month, year } = monthYear(days);
    out.push({ at: at(days), text: date.getUTCMonth() === 0 ? String(year) : month });
  }
  return out.length > 0 ? thinLabels(out) : [{ at: at(min), text: monthYear(min).month }];
}

function plotFor(width: number, height: number, yLabelTexts: string[]): Plot {
  const widest = yLabelTexts.reduce((acc, text) => Math.max(acc, estimateWidth(text)), 0);
  const left = Math.ceil(widest) + 8;
  const bottom = PAD.bottomLabels + PAD.bottomTitle;
  return {
    left,
    top: PAD.top,
    width: Math.max(10, width - left - PAD.right),
    height: Math.max(10, height - PAD.top - bottom),
  };
}

// --- The scene --------------------------------------------------------------------

function emptyScene(chart: StatsChart): ChartScene {
  return {
    chart,
    plot: { left: 0, top: 0, width: 0, height: 0 },
    xLabels: [],
    yLabels: [],
    yGrid: [],
    bars: [],
    boxes: [],
    pie: null,
    points: [],
    line: null,
    band: [],
    quartiles: [],
    meanX: null,
    medianX: null,
    barWidth: 0,
  };
}

export function buildScene(chart: StatsChart, width: number, height: number): ChartScene {
  if (width <= 0 || height <= 0) {
    return emptyScene(chart);
  }
  switch (chart.family) {
    case 'counts':
    case 'values':
    case 'segments':
      return barScene(chart, width, height);
    case 'boxes':
      return boxScene(chart, width, height);
    case 'pie':
      return pieScene(chart, width, height);
    case 'dots':
    case 'scatter':
      return pointScene(chart, width, height);
    case 'empty':
      return emptyScene(chart);
  }
}

/** The scale of an axis of numbers. A count has whole steps, but where it runs sideways. */
function scaleOf(axis: StatsCountAxis | StatsValueAxis, integer = axis.kind === 'count'): AxisScale {
  return niceScale(axis.min ?? 0, axis.max ?? 1, 5, integer);
}

function formatTick(value: number, scale: AxisScale): string {
  return decimals(value.toFixed(scale.decimals));
}

function catDomain(items: readonly StatsBin[]): { min: number; max: number } {
  return { min: items[0]?.from ?? 0, max: items[items.length - 1]?.to ?? 1 };
}

function binLabels(
  items: readonly StatsBin[],
  histogram: boolean,
  at: (value: number) => number,
): TickLabel[] {
  return histogram
    ? thinHistogramLabels(items, at)
    : thinLabels(
        items.map((item) => ({ at: at((item.from + item.to) / 2), text: item.label })),
      );
}

/** The plot, its value axis, and where a value is on either. */
type Frame = Pick<ChartScene, 'plot' | 'yLabels' | 'yGrid'> & {
  scale: AxisScale;
  toX: (value: number, domain: { min: number; max: number }) => number;
  toY: (value: number) => number;
};

function frameOf(
  chart: { valAxis: StatsCountAxis | StatsValueAxis },
  width: number,
  height: number,
): Frame {
  const scale = scaleOf(chart.valAxis);
  const texts = scale.ticks.map((tick) => formatTick(tick, scale));
  const plot = plotFor(width, height, texts);
  const share = (value: number, { min, max }: { min: number; max: number }) =>
    (value - min) / (max - min || 1);
  const toY = (value: number) => plot.top + plot.height - share(value, scale) * plot.height;
  return {
    plot,
    scale,
    toX: (value, domain) => plot.left + share(value, domain) * plot.width,
    toY,
    yLabels: scale.ticks.map((tick, i) => ({ at: toY(tick), text: texts[i] })),
    yGrid: scale.ticks.map(toY),
  };
}

type Slot = { item: number; left: number; width: number; gap: number };

function barScene(
  chart: StatsCounts | StatsValues | StatsSegments,
  width: number,
  height: number,
): ChartScene {
  const { scale, toY, toX: on, ...frame } = frameOf(chart, width, height);
  const domain = catDomain(chart.items);
  const toX = (value: number) => on(value, domain);
  const baseline = toY(Math.max(scale.min, Math.min(scale.max, 0)));
  const slots: Slot[] = chart.items.map(({ from, to }, item) => {
    const left = toX(from);
    const slot = toX(to) - left;
    const gap = slot >= 4 ? 2 : 0;
    return { item, left: left + gap / 2, width: slot - gap, gap };
  });
  const widest = Math.max(0, ...slots.map((slot) => slot.width));

  let bars: BarMark[][];
  let barWidth = widest;
  if (chart.family === 'segments') {
    const { series, stacked } = chart;
    const marks = slots.flatMap((slot) => {
      const { segments } = chart.items[slot.item];
      return stacked ? stackedBars(slot, segments, toY) : groupedBars(slot, segments, toY, baseline);
    });
    bars = series.map((_, index) => marks.filter((mark) => mark.series === index));
    barWidth = stacked ? widest : widest / series.length;
  } else {
    const values =
      chart.family === 'counts'
        ? chart.items.map((item) => item.count)
        : chart.items.map((item) => item.value);
    bars = [slots.flatMap((slot) => singleBar(slot, values[slot.item], toY, baseline))];
  }

  const inDomain = (value: number | null) =>
    value === null || value < domain.min || value > domain.max ? null : toX(value);
  return {
    ...emptyScene(chart),
    ...frame,
    xLabels: binLabels(chart.items, chart.histogram, toX),
    bars,
    meanX: chart.family === 'counts' ? inDomain(chart.mean) : null,
    medianX: chart.family === 'counts' ? inDomain(chart.median) : null,
    barWidth,
  };
}

/** A bar from the zero line up, or down. None for a bin without a value. */
function singleBar(
  { item, left, width }: Slot,
  value: number | null,
  toY: (value: number) => number,
  baseline: number,
): BarMark[] {
  if (value === null || value === 0) {
    return [];
  }
  const y = toY(value);
  return [
    {
      x: left,
      y: Math.min(y, baseline),
      width: Math.max(1, width),
      height: Math.max(1, Math.abs(baseline - y)),
      item,
      series: 0,
      rounded: value > 0,
    },
  ];
}

function stackedBars(
  { item, left, width }: Slot,
  segments: readonly StatsSegment[],
  toY: (value: number) => number,
): BarMark[] {
  const top = segments.findLastIndex((segment) => segment.count > 0);
  let stacked = 0;
  return segments.flatMap(({ count }, series) => {
    if (count <= 0) {
      return [];
    }
    const y1 = toY(stacked);
    stacked += count;
    const y2 = toY(stacked);
    return {
      x: left,
      y: y2,
      width: Math.max(1, width),
      // A surface gap between stacked segments, where there is room for one.
      height: Math.max(1, y1 - y2 - (series === top || y1 - y2 < 4 ? 0 : 1)),
      item,
      series,
      rounded: series === top,
    };
  });
}

function groupedBars(
  { item, left, width }: Slot,
  segments: readonly StatsSegment[],
  toY: (value: number) => number,
  baseline: number,
): BarMark[] {
  const each = width / segments.length;
  return segments.flatMap(({ count }, series) => {
    if (count <= 0) {
      return [];
    }
    const y = toY(count);
    return {
      x: left + each * series,
      y,
      width: Math.max(1, each - (each >= 4 ? 1 : 0)),
      height: Math.max(1, baseline - y),
      item,
      series,
      rounded: true,
    };
  });
}

function boxScene(chart: StatsBoxes, width: number, height: number): ChartScene {
  const { scale: _scale, toY, toX: on, ...frame } = frameOf(chart, width, height);
  const domain = catDomain(chart.items);
  const toX = (value: number) => on(value, domain);
  return {
    ...emptyScene(chart),
    ...frame,
    xLabels: binLabels(chart.items, chart.histogram, toX),
    boxes: chart.items.flatMap(({ from, to, box }, item) => {
      if (box === null) {
        return [];
      }
      const slot = toX(to) - toX(from);
      return {
        item,
        center: toX(from) + slot / 2,
        width: Math.max(2, Math.min(slot * 0.7, 44)),
        top: toY(box.q3),
        bottom: toY(box.q1),
        median: toY(box.q2),
        whiskerTop: toY(box.max),
        whiskerBottom: toY(box.min),
      };
    }),
  };
}

function pieScene(chart: StatsPie, width: number, height: number): ChartScene {
  const total = chart.items.reduce((sum, item) => sum + item.count, 0) || 1;
  const angle = (dives: number) => (dives / total) * 2 * Math.PI;
  return {
    ...emptyScene(chart),
    plot: { left: 0, top: 0, width, height },
    pie: {
      cx: width / 2,
      cy: height / 2,
      r: Math.max(10, Math.min(width, height) / 2 - 8),
      slices: chart.items.map(({ from, to }, item) => ({ item, from: angle(from), to: angle(to) })),
    },
  };
}

/** Where a dot's x goes, and the labels under the axis. */
function pointAxis(chart: StatsDots | StatsScatter, on: Frame['toX']) {
  if (chart.family === 'dots') {
    const domain = catDomain(chart.items);
    const toX = (value: number) => on(value, domain);
    return { toX, xLabels: binLabels(chart.items, false, toX) };
  }
  const { catAxis } = chart;
  if (catAxis.kind === 'date') {
    // A margin of a few days, so the first and last dots are not cut by the edge.
    const margin = Math.max(5, (catAxis.max - catAxis.min) * 0.02);
    const domain = { min: catAxis.min - margin, max: catAxis.max + margin };
    const toX = (value: number) => on(value, domain);
    return { toX, xLabels: yearOrMonthLabels(domain.min, domain.max, toX) };
  }
  const scale = scaleOf(catAxis, false);
  const toX = (value: number) => on(value, scale);
  const labels = scale.ticks.map((tick) => ({ at: toX(tick), text: formatTick(tick, scale) }));
  return { toX, xLabels: thinLabels(labels) };
}

function pointScene(chart: StatsDots | StatsScatter, width: number, height: number): ChartScene {
  const { scale: _scale, toY, toX: on, ...frame } = frameOf(chart, width, height);
  const { toX, xLabels } = pointAxis(chart, on);
  const scene = {
    ...emptyScene(chart),
    ...frame,
    xLabels,
    points: chart.points.x.map((x, index) => ({ x: toX(x), y: toY(chart.points.y[index]) })),
  };
  if (chart.family === 'dots') {
    const quartiles = chart.items.flatMap(({ from, to, quartiles }, item) => {
      if (quartiles === null) {
        return [];
      }
      const slot = toX(to) - toX(from);
      const { q1, q2, q3 } = quartiles;
      return {
        item,
        x: toX(from) + slot / 2,
        width: Math.min(slot * 0.7, 36),
        ys: [toY(q1), toY(q2), toY(q3)],
      };
    });
    return { ...scene, quartiles };
  }
  const { regression } = chart;
  if (regression === null) {
    return scene;
  }
  const { plot } = frame;
  const clampY = (value: number) =>
    Math.max(plot.top, Math.min(plot.top + plot.height, toY(value)));
  const { a, b, fromX, toX: endX, band } = regression;
  return {
    ...scene,
    line: { x1: toX(fromX), y1: clampY(a * fromX + b), x2: toX(endX), y2: clampY(a * endX + b) },
    band: band.map(({ x, low, high }) => ({ x: toX(x), low: clampY(low), high: clampY(high) })),
  };
}

// --- Hit testing --------------------------------------------------------------------

export function hitTest(scene: ChartScene, x: number, y: number): ChartSelection {
  const { chart } = scene;
  switch (chart.family) {
    case 'pie':
      return hitPie(scene, x, y);
    case 'scatter':
      return hitDot(scene, x, y);
    case 'dots':
      // Between the dots, a tap means the group.
      return hitDot(scene, x, y) ?? hitSlot(scene, chart.items, x);
    case 'segments':
      return hitSegment(scene, chart, x, y);
    case 'boxes':
    case 'counts':
    case 'values':
      return hitSlot(scene, chart.items, x);
    case 'empty':
      return null;
  }
}

type ItemSelection = Extract<ChartSelection, { kind: 'item' }>;

function hitSlot(scene: ChartScene, items: readonly StatsBin[], x: number): ItemSelection | null {
  const { plot } = scene;
  if (items.length === 0 || x < plot.left - 4 || x > plot.left + plot.width + 4) {
    return null;
  }
  const domain = catDomain(items);
  const value = domain.min + ((x - plot.left) / plot.width) * (domain.max - domain.min);
  const clamped = Math.max(domain.min, Math.min(domain.max, value));
  const index = items.findIndex((item) => clamped >= item.from && clamped <= item.to);
  return index >= 0 ? { kind: 'item', item: index, segment: null } : null;
}

/** Within the column, the exact segment if the finger is on one, else the whole. */
function hitSegment(scene: ChartScene, chart: StatsSegments, x: number, y: number): ChartSelection {
  const slot = hitSlot(scene, chart.items, x);
  if (slot === null) {
    return null;
  }
  const hit = scene.bars.flat().find(
    (mark) =>
      mark.item === slot.item &&
      (chart.stacked || (x >= mark.x - 1 && x <= mark.x + mark.width + 1)) &&
      y >= mark.y - 2 &&
      y <= mark.y + mark.height + 2,
  );
  return hit ? { ...slot, segment: hit.series } : slot;
}

function hitPie(scene: ChartScene, x: number, y: number): ChartSelection {
  const pie = scene.pie;
  if (!pie) {
    return null;
  }
  const dx = x - pie.cx;
  const dy = y - pie.cy;
  if (dx * dx + dy * dy > pie.r * pie.r) {
    return null;
  }
  // Clockwise from twelve.
  let angle = Math.atan2(dx, -dy);
  if (angle < 0) {
    angle += 2 * Math.PI;
  }
  const slice = pie.slices.find((s) => angle >= s.from && angle < s.to);
  return slice ? { kind: 'item', item: slice.item, segment: null } : null;
}

function hitDot(scene: ChartScene, x: number, y: number): ChartSelection {
  let best = -1;
  let bestDistance = DOT_HIT_RADIUS * DOT_HIT_RADIUS;
  scene.points.forEach((point, index) => {
    const distance = (point.x - x) ** 2 + (point.y - y) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best >= 0 ? { kind: 'point', point: best } : null;
}

/** The band of a confidence area as a closed outline, top edge then bottom edge. */
export function bandOutline(band: ChartScene['band']): { x: number; y: number }[] {
  return [...band.map((b) => ({ x: b.x, y: b.high })), ...[...band].reverse().map((b) => ({ x: b.x, y: b.low }))];
}
