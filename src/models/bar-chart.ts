// AI-generated (Claude)
// What the plain bar chart (components/bar-chart.tsx) draws: figures the app has worked out
// already, such as what SSI knows of a site. The logbook's own charts come out of the core's
// chart engine instead (stats-chart-layout.ts).

/** One bar. `value` is what is drawn, `label` what sits on the axis. */
export type StatBar = {
  key: string;
  label: string;
  value: number;
  /** The bar in words, for the accessibility label and the line over the chart. */
  caption: string;
};
