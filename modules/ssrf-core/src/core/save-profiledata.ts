// AI-generated (Claude)
// Port of core/save-profiledata.cpp: what the profile is drawn from, as CSV. The subtitles
// for a video are left out, which only the desktop can write.

import { TISSUES } from './deco';
import { formatFixed } from './format';
import type { Dive } from './model';
import { createPlotInfoNew, Velocity, type PlotInfo } from './profile';
import { MAX_O2_SENSORS } from './samples';

type Values = Int32Array | Float64Array;

/** A column of the file. Its value at point `i` is at `offset + i * stride`. */
type CsvColumn = {
  name: string;
  values: Values;
  stride: number;
  offset: number;
  text: (value: number) => string;
};

const column = (
  name: string,
  values: Values,
  text: (value: number) => string = String,
): CsvColumn => ({ name, values, stride: 1, offset: 0, text });

const double = (name: string, values: Float64Array): CsvColumn =>
  column(name, values, (value) => formatFixed(value, 6));

/** One column for each of several values that a point has. */
const spread = (values: Int32Array, count: number, name: (index: number) => string): CsvColumn[] =>
  Array.from({ length: count }, (_, offset) => ({
    name: name(offset),
    values,
    stride: count,
    offset,
    text: String,
  }));

function columnsOf(pi: PlotInfo): CsvColumn[] {
  const sensor = spread(pi.sensorPressure, pi.nrCylinders, (c) => `pressure_${c}_cylinder`);
  const interpolated = spread(
    pi.interpolatedPressure,
    pi.nrCylinders,
    (c) => `pressure_${c}_interpolated`,
  );
  const none = new Int32Array(0);
  return [
    column('in_deco', pi.inDeco),
    column('sec', pi.sec),
    ...sensor.flatMap((measured, c) => [measured, interpolated[c]]),
    column('temperature', pi.temperature),
    column('depth', pi.depth),
    column('ceiling', pi.ceiling),
    ...spread(pi.ceilings ?? none, TISSUES, (ci) => `ceiling_${ci}`),
    ...spread(pi.percentages ?? none, TISSUES, (ci) => `percentage_${ci}`),
    column('ndl', pi.ndl),
    column('tts', pi.tts),
    column('rbt', pi.rbt),
    column('stoptime', pi.stoptime),
    column('stopdepth', pi.stopdepth),
    column('cns', pi.cns),
    column('smoothed', pi.smoothed),
    column('sac', pi.sac),
    column('running_sum', pi.runningSum),
    double('pressureo2', pi.po2),
    double('pressuren2', pi.pn2),
    double('pressurehe', pi.phe),
    column('o2pressure', pi.o2pressure),
    ...spread(pi.o2sensor, MAX_O2_SENSORS, (i) => `o2sensor${i}`),
    column('o2setpoint', pi.o2setpoint),
    column('scr_oc_po2', pi.scrOcPo2),
    column('mod', pi.mod),
    column('ead', pi.ead),
    column('end', pi.end),
    column('eadd', pi.eadd),
    column('velocity', pi.velocity, (value) => Velocity[value]),
    column('speed', pi.speed),
    column('in_deco_calc', pi.inDecoCalc),
    column('ndl_calc', pi.ndlCalc),
    column('tts_calc', pi.ttsCalc),
    column('stoptime_calc', pi.stoptimeCalc),
    column('stopdepth_calc', pi.stopdepthCalc),
    column('pressure_time', pi.pressureTime),
    column('heartbeat', pi.heartbeat),
    column('bearing', pi.bearing),
    double('ambpressure', pi.ambpressure),
    double('gfline', pi.gfline),
    double('surface_gf', pi.surfaceGf),
    double('density', pi.density),
    column('icd_warning', pi.icdWarning),
  ];
}

/** One table for each dive, of its first computer, with an empty line after each. */
export function profiledataCsv(dives: readonly Dive[]): string {
  const lines: string[] = [];
  for (const dive of dives) {
    const pi = createPlotInfoNew(dive, dive.dcs[0], null, { tissues: true });
    const columns = columnsOf(pi);
    lines.push(columns.map(({ name }) => `"${name}"`).join(','));
    for (let i = 0; i < pi.nr; i += 1) {
      let line = '';
      for (const { values, stride, offset, text } of columns) {
        line += `${line && ','}"${text(values[offset + i * stride])}"`;
      }
      lines.push(line);
    }
    lines.push('');
  }
  return lines.length > 0 ? `${lines.join('\n')}\n` : '';
}
