// AI-generated (Claude)
// Port of core/gaspressures.{h,cpp}: the pressure of a cylinder where nobody recorded one.
//
// The stretches a cylinder is breathed from are its segments. What a segment begins or ends
// with may be missing, as may readings within it. Both are filled in by how much the diver
// must have breathed, which goes with the ambient pressure times the time.

import { depthToMbar, getDiveStatusAt, hasGaschangeEvent } from './dive';
import { DivemodeLoop, GasmixLoop } from './event';
import { DiveMode } from './gas';
import { CylinderUse, SURFACE_THRESHOLD, type Dive, type DiveComputer } from './model';
import { idiv, lrint, toInt } from './numeric';
import { prefs } from './prefs';
import { getPlotPressure, type PlotInfo } from './profile';

/** A stretch without a gap in the use of the cylinder. */
type Segment = {
  /** mbar, 0 for not known */
  start: number;
  end: number;
  /** s */
  tStart: number;
  tEnd: number;
  /** mbar times s over the segment */
  pressureTime: number;
};

/**
 * The missing beginnings and ends. After a switch to another gas the last segment has no
 * end, and there may be more without either, until one has an end. Up to there the pressure
 * is handed out, by pressure-time where `bySac`.
 */
function fillMissingSegmentPressures(list: Segment[], bySac: boolean): void {
  for (let i = 0; i < list.length; i += 1) {
    let { start } = list[i];
    let last = i;
    let ptSum = list[i].pressureTime;
    while (!list[last].end && last + 1 < list.length) {
      last += 1;
      ptSum += list[last].pressureTime;
    }
    const end = list[last].end || start;
    if (!start) start = end;
    list[i].start = start;
    list[last].end = end;

    if (bySac) {
      let pt = 0;
      for (;;) {
        pt += list[i].pressureTime;
        const pressure = ptSum ? start - lrint(((start - end) * pt) / ptSum) : start;
        list[i].end = pressure;
        if (i === last) break;
        i += 1;
        list[i].start = pressure;
      }
    } else {
      const from = list[i];
      const to = list[last];
      const duration = to.tStart - to.tEnd;
      // An integer division, and so 0 or 1 in most cases. As in the core.
      from.end =
        from.tEnd && duration
          ? lrint(start - (start - end) * idiv(from.tStart - to.tEnd, duration))
          : start;
    }
  }
}

/** The pressure-time of a whole segment, and that up to the point `cur`. */
function accumulatedPressureTime(
  segment: Segment,
  pi: PlotInfo,
  cur: number,
): { total: number; accumulated: number } {
  let first = cur;
  while (first > 0 && pi.sec[first - 1] >= segment.tStart) first -= 1;
  let total = 0;
  let accumulated = 0;
  for (let i = first; i < pi.nr; i += 1) {
    total += pi.pressureTime[i];
    if (pi.sec[i] >= segment.tEnd) break;
    if (i <= cur) accumulated += pi.pressureTime[i];
  }
  return { total, accumulated };
}

function fillMissingTankPressures(
  dive: Dive,
  pi: PlotInfo,
  track: Segment[],
  cylinder: number,
): void {
  if (track.length === 0) return;
  // A diluent or oxygen cylinder empties with the time, whatever the depth.
  const bySac = dive.cylinders[cylinder].cylinderUse === CylinderUse.OC_GAS;
  fillMissingSegmentPressures(track, bySac);

  let current = track[0].start;
  let next = 0;
  let lastSegment: Segment | undefined;
  let total = 0;
  let accumulated = 0;
  // The first point is a filler. The second is too, but may stand in for a sample at 0.
  for (let i = 1; i < pi.nr; i += 1) {
    const measured = getPlotPressure(pi, i, cylinder);
    if (measured) {
      lastSegment = undefined;
      current = measured;
      continue;
    }
    const sec = pi.sec[i];
    while (next < track.length && track[next].tEnd < sec) next += 1;
    if (next === track.length) break;
    const segment = track[next];
    if (segment.tStart > sec) continue;

    const at = cylinder + i * pi.nrCylinders;
    if (!segment.pressureTime) {
      pi.sensorPressure[at] = current;
      continue;
    }
    if (segment === lastSegment) {
      accumulated += pi.pressureTime[i];
    } else {
      ({ total, accumulated } = accumulatedPressureTime(segment, pi, i));
      lastSegment = segment;
    }

    const change = segment.end - segment.start;
    if (!bySac) {
      const slope = change / (segment.tEnd - segment.tStart);
      current = lrint(segment.start + slope * (sec - segment.tStart));
    } else if (total) {
      current = lrint(segment.start + (change / total) * accumulated);
    }
    pi.interpolatedPressure[at] = current;
  }
}

/** mbar times s from one point to the next. None is counted at the surface. */
function calcPressureTime(dive: Dive, pi: PlotInfo, i: number): number {
  const depth = idiv(pi.depth[i - 1] + pi.depth[i], 2);
  if (depth <= SURFACE_THRESHOLD) return 0;
  return depthToMbar(dive, depth) * (pi.sec[i] - pi.sec[i - 1]);
}

/** Fills in what `pi` lacks of the pressures of one cylinder. */
export function populatePressureInformation(
  dive: Dive,
  dc: DiveComputer,
  pi: PlotInfo,
  sensor: number,
): void {
  const cylinder = dive.cylinders[sensor];
  if (!cylinder) return;
  if (!cylinder.start && !cylinder.end && !cylinder.sampleStart && !cylinder.sampleEnd) return;

  const { nr, nrCylinders, sec, sensorPressure } = pi;
  let first = -1;
  let last = -1;
  for (let i = 0; i < nr; i += 1) {
    if (!sensorPressure[sensor + i * nrCylinders]) continue;
    if (first < 0) first = i;
    last = i;
  }
  if (first === last) return;

  // By how much of the breathed gas comes out of the cylinder.
  const gasfactor = (mode: DiveMode): number => {
    if (mode === DiveMode.CCR) return 0.0;
    return mode === DiveMode.PSCR ? prefs.pscrRatio / 1000.0 : 1.0;
  };

  // Gas changes matter only to a cylinder that is in one itself.
  const hasGaschange = hasGaschangeEvent(dive, dc, sensor);
  const loopGas = new GasmixLoop(dive, dc);
  const loopMode = new DivemodeLoop(dc);

  const track: Segment[] = [];
  let current: Segment | undefined;
  let missing = false;
  /** Whether the current segment has a reading at every point so far. */
  let dense = true;
  for (let i = first; i <= last; i += 1) {
    const at = sensor + i * nrCylinders;
    const pressure = sensorPressure[at];
    const [divemode, cylinderIndex] = getDiveStatusAt(dive, dc, sec[i], loopMode, loopGas);

    if (current) {
      const pressureTime = toInt(calcPressureTime(dive, pi, i) * gasfactor(divemode) + 0.5);
      pi.pressureTime[i] = pressureTime;
      current.pressureTime += pressureTime;
      current.tEnd = sec[i];
      if (pressure) current.end = pressure;
    }

    if (hasGaschange && cylinderIndex >= 0 && cylinderIndex !== sensor) {
      current = undefined;
      sensorPressure[at] = 0;
    } else if (current && !pressure) {
      missing = true;
      dense = false;
    } else if (!current || !dense) {
      // After a switch, or after a gap that is to be filled.
      current = { start: pressure, end: 0, tStart: sec[i], tEnd: sec[i], pressureTime: 0 };
      track.push(current);
      dense = true;
    }
  }

  if (missing) fillMissingTankPressures(dive, pi, track, sensor);
}
