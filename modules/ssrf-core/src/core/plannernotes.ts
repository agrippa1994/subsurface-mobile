// AI-generated (Claude)
// Port of core/plannernotes.cpp: the HTML that describes a plan, which becomes the notes of
// the planned dive.

import { depthToAtm, depthToBar, depthToMbar, divemodeTextUi, getCylinder } from './dive';
import { updateCylinderRelatedInfo } from './divelist';
import { DivemodeLoop } from './event';
import { formatFixed, minutesAndSeconds, pad2 } from './format';
import {
  DiveMode,
  fillPressures,
  gasCompressibilityFactor,
  gasmixDistance,
  GASMIX_AIR,
  GASMIX_INVALID,
  gasName,
  getHe,
  isobaricCounterdiffusion,
  isothermalPressure,
  type GasMix,
  type IcdData,
} from './gas';
import { CylinderUse, state, SURFACE_THRESHOLD, type Cylinder, type Dive } from './model';
import { idiv, lrint, toInt } from './numeric';
import { PlannerError, type DiveDataPoint, type DivePlan } from './planner';
import { DecoMode, prefDecoMode, prefs } from './prefs';
import { getCurrentDate } from './qthelper';
import { getDepthUnits, getPressureUnits, getVolumeUnits, pressureToAltitude } from './units';
import { subsurfaceCanonicalVersion } from './version';

/** What the notes hold in the place of the plan variations, until those are computed. */
export const VARIATIONS = 'VARIATIONS';

/** minutes, rounded from seconds */
const toMinutes = (seconds: number): number => idiv(seconds + 30, 60);

/** Minutes until the surface. */
function duration(plan: DivePlan): number {
  let seconds = 0;
  let lastDepth = 0;
  for (const dp of plan.dp) {
    if (dp.time > seconds && (dp.depth > SURFACE_THRESHOLD || lastDepth > SURFACE_THRESHOLD)) {
      seconds = dp.time;
      lastDepth = dp.depth;
    }
  }
  return toMinutes(seconds);
}

const warning = (text: string): string => `<span style='color: red;'>Warning: </span> ${text}`;

/** "%+.1f". The sum is for -0, which C++ does not get from its integers. */
const signed = (value: number, decimals: number): string =>
  `${value < 0 ? '' : '+'}${formatFixed(value + 0, decimals)}`;

const ICD_HEADER =
  '<div>Isobaric counterdiffusion information:' +
  "<table><tr><td align='left'><b>runtime</b></td>" +
  "<td align='center'><b>gaschange</b></td>" +
  "<td style='padding-left: 15px;'><b>&#916;He</b></td>" +
  "<td style='padding-left: 20px;'><b>&#916;N&#8322;</b></td>" +
  "<td style='padding-left: 10px;'><b>max &#916;N&#8322;</b></td></tr>";

/** The two rows of a trimix gas change: the fractions, and the partial pressures. */
function icdRows(icd: IcdData, seconds: number, mbar: number, from: GasMix, to: GasMix): string {
  const colour = 5 * icd.dN2 > -icd.dHe ? 'red' : '#383838';
  const percent = (value: number): string => `${signed(value, 1).padStart(5)}%`;
  // The core divides by a float here.
  const bar = (product: number, by: number): string =>
    `${signed(Math.fround(Math.fround(product) / by), 2).padStart(5)}bar`;
  const minutes = String(toMinutes(seconds)).padStart(3);
  return (
    `<tr><td rowspan='2' style= 'vertical-align:top;'>${minutes}min</td>` +
    `<td rowspan=2 style= 'vertical-align:top;'>${gasName(from)}→` +
    `${gasName(to)}</td><td style='padding-left: 10px;'>${percent(icd.dHe / 10.0)}</td>` +
    `<td style= 'padding-left: 15px; color:${colour};'>${percent(icd.dN2 / 10.0)}</td>` +
    `<td style='padding-left: 15px;'>${percent(0.2 * (-icd.dHe / 10.0))}</td></tr>` +
    `<tr><td style='padding-left: 10px;'>${bar(mbar * icd.dHe, 1e6)}</td>` +
    `<td style='padding-left: 15px; color:${colour};'>${bar(mbar * icd.dN2, 1e6)}</td>` +
    `<td style='padding-left: 15px;'>${bar(mbar * -icd.dHe, 5e6)}</td></tr>`
  );
}

/** Gathers the gas changes where isobaric counterdiffusion may matter. */
class IcdTable {
  private rows = '';
  private exceeded = false;

  /** `mbar` is the ambient pressure at the change. */
  add(seconds: number, mbar: number, from: GasMix, to: GasMix): void {
    const { exceeded, icd } = isobaricCounterdiffusion(from, to);
    if (exceeded) this.exceeded = true;
    if (icd.dN2 > 0) this.rows += icdRows(icd, seconds, mbar, from, to);
  }

  toHtml(): string {
    if (!this.rows || !prefs.showIcd) return '';
    const text = this.exceeded
      ? "<span style='color: red;'>Warning:</span> Isobaric counterdiffusion conditions exceeded!"
      : '';
    return `${ICD_HEADER}${this.rows}</tbody></table>\n${text}<br/></div>\n`;
  }
}

export function getPlannerDisclaimerFormatted(): string {
  const deco = prefDecoMode(true) === DecoMode.VPMB ? 'VPM-B' : 'BUHLMANN';
  return (
    `DISCLAIMER / WARNING: THIS IMPLEMENTATION OF THE ${deco} ` +
    'ALGORITHM AND A DIVE PLANNER IMPLEMENTATION BASED ON THAT HAS ' +
    'RECEIVED ONLY A LIMITED AMOUNT OF TESTING. WE STRONGLY RECOMMEND NOT TO ' +
    'PLAN DIVES SIMPLY BASED ON THE RESULTS GIVEN HERE.'
  );
}

/** Why there is no plan at all. */
function failure(error: PlannerError): string | undefined {
  switch (error) {
    case PlannerError.OK:
    case PlannerError.RECREATIONAL_EXCEEDS_NDL:
      return undefined;
    case PlannerError.TIMEOUT:
      return 'Decompression calculation aborted due to excessive time';
    case PlannerError.INAPPROPRIATE_GAS:
      return (
        'One or more tanks with a tank use type inappropriate for the selected dive mode are ' +
        'included in the dive plan. Please change them to appropriate tanks to enable the ' +
        'generation of a dive plan.'
      );
    case PlannerError.NO_SUITABLE_BAILOUT_GAS:
      return (
        'No suitable gas for OC bailout at the planned final depth found in the gaslist. ' +
        'Please add an OC-gas with an MOD suitable for the planned final depth to enable the ' +
        'generation of a dive plan.'
      );
  }
}

export function addPlanToNotes(
  plan: DivePlan,
  dive: Dive,
  showDisclaimer: boolean,
  error: PlannerError,
): void {
  if (plan.dp.length === 0) return;
  const message = failure(error);
  if (message !== undefined) {
    dive.notes = `${warning(message)}<br/>`;
    return;
  }

  let out = '';
  if (error === PlannerError.RECREATIONAL_EXCEEDS_NDL) {
    // Still shown in full, but not to be mistaken for a valid plan.
    out +=
      warning(
        'This dive exceeds the no-decompression limit for recreational mode and would ' +
          'require decompression stops. Reduce the depth or duration of the dive, or select a ' +
          'decompression planning mode.',
      ) + '<br/>';
  }
  if (showDisclaimer) out += `<div><b>${getPlannerDisclaimerFormatted()}</b><br/>\n</div>\n`;

  out += `<div>\n<b>Subsurface (${subsurfaceCanonicalVersion()}) dive plan</b> `;
  const interval = plan.surfaceInterval;
  if (interval < 0) {
    dive.notes = `${out}(overlapping dives detected)`;
    return;
  }
  if (interval < 48 * 3600) {
    const minutes = idiv(interval, 60);
    out += `(surface interval  ${idiv(minutes, 60)}:${pad2(minutes % 60)}) `;
  }
  out += `created on ${getCurrentDate()}<br/>\n`;
  const variations = prefs.displayVariations && prefDecoMode(true) !== DecoMode.RECREATIONAL;
  out += `Runtime: ${duration(plan)}min${variations ? VARIATIONS : ''}<br/>\n</div>\n`;

  const icd = new IcdTable();
  const { html, lastBottom } = prefs.verbatimPlan
    ? verbatimSegments(plan, dive, icd)
    : segmentTable(plan, dive, icd);
  out += html;

  dive.cns = 0;
  dive.maxcns = 0;
  updateCylinderRelatedInfo(state.log.dives, dive);
  out += `<div>\nCNS: ${dive.cns}%<br/>\nOTU: ${dive.otu}<br/>\n</div>\n`;
  out += settings(plan);
  out += gasConsumption(dive, lastBottom);
  out += icd.toHtml();
  out += po2Warnings(plan, dive);
  dive.notes = out;
}

// --- The segments ------------------------------------------------------------------

/** One waypoint, with what the decision to print it looks at. */
type Segment = {
  dp: DiveDataPoint;
  next: DiveDataPoint | undefined;
  mix: GasMix;
  /** Of the next waypoint. Air at the end. */
  nextMix: GasMix;
  isAscent: boolean;
  gasChangeBefore: boolean;
  gasChangeAfter: boolean;
  loopChangeBefore: boolean;
  loopChangeAfter: boolean;
  /** The next waypoint is at another depth. */
  depthChangesAfter: boolean;
};

/** What the segments printed before leave behind. */
type Printed = {
  depth: number;
  time: number;
  entered: boolean;
  /** Of the last gas that was named. */
  mix: GasMix;
  setpoint: number;
  divemode: DiveMode;
};

type Segments = {
  html: string;
  /** The last one entered, where the minimum gas counts. */
  lastBottom: DiveDataPoint | undefined;
};

/** Goes over the waypoints that have something to say. */
function forEachSegment(
  plan: DivePlan,
  dive: Dive,
  visit: (segment: Segment, printed: Printed) => void,
): DiveDataPoint | undefined {
  const printed: Printed = {
    depth: 0,
    time: 0,
    entered: true,
    mix: GASMIX_INVALID,
    setpoint: -1,
    divemode: DiveMode.UNDEF_COMP_TYPE,
  };
  let lastBottom: DiveDataPoint | undefined;
  const points = plan.dp.filter((dp) => dp.time !== 0);
  points.forEach((dp, index) => {
    const next: DiveDataPoint | undefined = points[index + 1];
    const mix = getCylinder(dive, dp.cylinderid).gasmix;
    const nextMix = next ? getCylinder(dive, next.cylinderid).gasmix : GASMIX_AIR;
    const segment: Segment = {
      dp,
      next,
      mix,
      nextMix,
      isAscent: dp.depth < printed.depth,
      gasChangeBefore: gasmixDistance(printed.mix, mix) !== 0,
      gasChangeAfter: next !== undefined && gasmixDistance(mix, nextMix) !== 0,
      loopChangeBefore: printed.setpoint !== dp.setpoint || printed.divemode !== dp.divemode,
      loopChangeAfter:
        next !== undefined && (dp.setpoint !== next.setpoint || dp.divemode !== next.divemode),
      depthChangesAfter: next !== undefined && dp.depth !== next.depth,
    };
    const changesBefore = segment.gasChangeBefore || segment.loopChangeBefore;
    const changesAfter = segment.gasChangeAfter || segment.loopChangeAfter;
    // A leg of an ascent on which nothing happens.
    if (
      !dp.entered &&
      dp.depth !== printed.depth &&
      segment.depthChangesAfter &&
      !changesBefore &&
      !changesAfter
    ) {
      return;
    }
    // The time at the surface.
    if (printed.depth === 0 && dp.depth === 0 && !next) return;
    if (
      dp.time - printed.time < 10 &&
      dp.depth === printed.depth &&
      !(segment.gasChangeAfter && segment.depthChangesAfter)
    ) {
      return;
    }
    if (dp.entered && next && !next.entered) lastBottom = dp;
    visit(segment, printed);
    printed.depth = dp.depth;
    printed.entered = dp.entered;
  });
  return lastBottom;
}

/** One sentence for every change of depth and gas. */
function verbatimSegments(plan: DivePlan, dive: Dive, icd: IcdTable): Segments {
  let html = '';
  let printedDepth = 0;
  let anyBefore = false;
  const lastBottom = forEachSegment(plan, dive, (segment, printed) => {
    const { dp, next, mix, nextMix } = segment;
    const { value, frac, unit } = getDepthUnits(dp.depth);
    const where = `${formatFixed(value, frac)} ${unit}`;
    const when =
      `${minutesAndSeconds(dp.time - printed.time)} min - runtime ` +
      `${minutesAndSeconds(dp.time)} on ${gasName(mix)}`;
    const setpoint = formatFixed(dp.setpoint / 1000.0, 1);
    if (dp.depth !== printedDepth) {
      const gasChangeUnderWay = segment.gasChangeAfter && segment.depthChangesAfter;
      if (prefs.displayTransitions || dp.entered || !next || gasChangeUnderWay) {
        const verb = dp.depth < printedDepth ? 'Ascend' : 'Descend';
        const loop = dp.setpoint ? ` (SP = ${setpoint}bar)` : '';
        html += `${verb} to ${where} in ${when}${loop}<br/>\n`;
      }
      printedDepth = dp.depth;
      printed.time = dp.time;
    } else if (segment.depthChangesAfter || segment.gasChangeAfter) {
      const loop = dp.setpoint ? `(SP = ${setpoint}bar CCR)` : divemodeTextUi[dp.divemode];
      html += `Stay at ${where} for ${when} ${loop}<br/>\n`;
      printed.time = dp.time;
    }

    if (segment.gasChangeAfter || segment.gasChangeBefore) {
      if (anyBefore) {
        html += `Switch gas to ${gasName(nextMix)}`;
        if (next?.setpoint) {
          html += ` (SP = ${formatFixed(next.setpoint / 1000.0, 1)}bar)`;
        } else if (segment.isAscent && getHe(printed.mix) > 0) {
          icd.add(dp.time, depthToMbar(dive, dp.depth), printed.mix, nextMix);
        }
        html += '<br/>\n';
      }
      printed.mix = nextMix;
    }
    anyBefore = true;
  });
  return { html, lastBottom };
}

/** A table with a row for every segment but the ascents between two stops. */
function segmentTable(plan: DivePlan, dive: Dive, icd: IcdTable): Segments {
  const cell = (text: string): string =>
    `<td style='padding-left: 10px; float: right;'>${text}</td>`;
  const minutes = (seconds: number): string => cell(`${String(toMinutes(seconds)).padStart(3)}min`);
  const isOcDive = dive.dcs[0].divemode === DiveMode.OC;

  /** `dp` is breathing `mix`, which `printed` has not seen. The change is at `changeDepth`. */
  const gasCell = (
    printed: Printed,
    dp: DiveDataPoint,
    mix: GasMix,
    modeBefore: DiveMode,
    changeTime: number,
    changeDepth: number,
  ): string => {
    let detail = '';
    if (dp.setpoint) {
      detail = `(SP = ${formatFixed(dp.setpoint / 1000.0, 1)}bar CCR)`;
    } else {
      if (!isOcDive && modeBefore !== dp.divemode) detail = divemodeTextUi[dp.divemode];
      if (getHe(printed.mix) > 0) {
        icd.add(changeTime, depthToMbar(dive, changeDepth), printed.mix, mix);
      }
    }
    printed.setpoint = dp.setpoint;
    printed.mix = mix;
    printed.divemode = dp.divemode;
    return (
      "<td style='padding-left: 10px; color: red; float: left;'>" +
      `<b>${gasName(mix)} ${detail}</b></td>`
    );
  };

  let rows = '';
  const lastBottom = forEachSegment(plan, dive, (segment, printed) => {
    const { dp, next, mix, nextMix, isAscent } = segment;
    const changesAfter = segment.gasChangeAfter || segment.loopChangeAfter;
    // What is left out, unless transitions are wanted, are ascents to a stop that do not end
    // with a gas change. The first computed segment is shown if it ends with one.
    const shown =
      prefs.displayTransitions ||
      dp.entered ||
      !next ||
      segment.depthChangesAfter ||
      (changesAfter && (printed.entered || !isAscent)) ||
      (printed.entered && !dp.entered && !segment.depthChangesAfter);
    if (!shown) return;

    let symbol = '-'; // a deco stop
    if (isAscent) symbol = '↑';
    else if (dp.depth > printed.depth) symbol = '↓';
    else if (dp.entered) symbol = '→';

    const { value, unit } = getDepthUnits(dp.depth);
    rows += `<tr><td style='padding-left: 10px; float: right;'>${symbol}</td>`;
    rows += cell(formatFixed(value, 0).padStart(3) + unit);
    if (prefs.displayDuration) rows += minutes(dp.time - printed.time);
    if (prefs.displayRuntime) rows += minutes(dp.time);

    // The gas is named with the stop it is breathed on. Only where no stop follows, it is
    // named with the ascent that ends with the change.
    if (isAscent && segment.gasChangeAfter && next?.entered) {
      rows += gasCell(printed, next, nextMix, dp.divemode, dp.time, dp.depth);
    } else if (segment.gasChangeBefore || segment.loopChangeBefore) {
      rows += gasCell(printed, dp, mix, printed.divemode, printed.time, dp.depth);
    } else {
      rows += '<td>&nbsp;</td>';
    }
    rows += '</tr>\n';
    // Only the time that is displayed, so that rounding errors do not add up.
    printed.time += toMinutes(dp.time - printed.time) * 60;
  });

  const head = (text: string): string => `<th style='padding-left: 10px;'>${text}</th>`;
  const html =
    '<table>\n<thead>\n<tr><th></th><th>depth</th>' +
    (prefs.displayDuration ? head('duration') : '') +
    (prefs.displayRuntime ? head('runtime') : '') +
    "<th style='padding-left: 10px; float: left;'>gas</th></tr>\n</thead>\n" +
    `<tbody style='float: left;'>\n${rows}</tbody>\n</table>\n<br/>\n`;
  return { html, lastBottom };
}

// --- The rest ------------------------------------------------------------------------

function settings(plan: DivePlan): string {
  let model: string;
  const factors = `GFLow = ${plan.gflow}% and GFHigh = ${plan.gfhigh}%`;
  switch (prefDecoMode(true)) {
    case DecoMode.BUEHLMANN:
      model = `Bühlmann ZHL-16C with ${factors}`;
      break;
    case DecoMode.RECREATIONAL:
      model = `Recreational mode based on Bühlmann ZHL-16B with ${factors}`;
      break;
    case DecoMode.VPMB:
      model = plan.vpmbConservatism
        ? `VPM-B at +${plan.vpmbConservatism} conservatism`
        : 'VPM-B at nominal conservatism';
      if (plan.effGflow) model += `, effective GF=${plan.effGflow}/${plan.effGfhigh}`;
      break;
  }
  const altitude = getDepthUnits(pressureToAltitude(plan.surfacePressure));
  return (
    `<div>\nDeco model: ${model}<br/>\n` +
    `ATM pressure: ${plan.surfacePressure}mbar ` +
    `(${toInt(altitude.value)}${altitude.unit})<br/>\n</div>\n`
  );
}

/** mbar: what is left in a cylinder when it seems silly to breathe it further down. */
const MIN_CYLINDER_PRESSURE = 10000;

const inPressure = (mbar: number): string => {
  const { value, unit } = getPressureUnits(mbar);
  return formatFixed(value, 0) + unit;
};
const inVolume = (ml: number): string => {
  const { value, unit } = getVolumeUnits(ml);
  return formatFixed(value, 0) + unit;
};

function gasConsumption(dive: Dive, lastBottom: DiveDataPoint | undefined): string {
  const { divemode } = dive.dcs[0];
  let out = '<div>\n';
  if (divemode === DiveMode.CCR) {
    out += 'Gas consumption (CCR legs excluded):';
  } else {
    const bottom = getVolumeUnits(prefs.bottomsac);
    const deco = getVolumeUnits(prefs.decosac);
    // None for litres, two for cubic feet.
    const frac = bottom.frac === 1 ? 0 : bottom.frac;
    out +=
      `Gas consumption (based on SAC ${formatFixed(bottom.value, frac)}|` +
      `${formatFixed(deco.value, frac)}${bottom.unit}/min):`;
  }
  out += '<br/>\n';
  dive.cylinders.forEach((cyl, index) => {
    if (cyl.cylinderUse === CylinderUse.NOT_USED) return;
    const name = `<span style='color: red;'><b>${gasName(cyl.gasmix)}</b></span>`;
    const isUsed = lrint(getVolumeUnits(cyl.gasUsed).value) > 0;
    if (!cyl.size) {
      out += `${inVolume(cyl.gasUsed)} of ${name}`;
      if (isUsed) out += ` (${inVolume(cyl.decoGasUsed)} during planned ascent)`;
    } else {
      const ascentMbar = ascentStartPressure(cyl) - cyl.end;
      out += `${inVolume(cyl.gasUsed)}/${inPressure(cyl.start - cyl.end)} of ${name}`;
      if (isUsed) {
        out +=
          ` (${inVolume(cyl.decoGasUsed)}/${inPressure(lrint(ascentMbar))}` + ' in planned ascent)';
      }
      const isLastBottom =
        lastBottom !== undefined &&
        index === lastBottom.cylinderid &&
        divemode === DiveMode.OC &&
        prefDecoMode(true) !== DecoMode.RECREATIONAL;
      out += reserveNote(cyl, dive, isLastBottom ? lastBottom : undefined, ascentMbar);
    }
    out += '<br/>\n';
  });
  return `${out}</div>\n`;
}

/** mbar, not rounded: what the cylinder reads when the ascent starts. */
export function ascentStartPressure(cyl: Cylinder): number {
  const remaining = lrint(
    (cyl.end * cyl.size) / 1000.0 / gasCompressibilityFactor(cyl.gasmix, cyl.end / 1000.0),
  );
  return isothermalPressure(cyl.gasmix, 1.0, remaining + cyl.decoGasUsed, cyl.size) * 1000;
}

/**
 * Whether the gas lasts, and the minimum gas where that is the cylinder of the last bottom
 * segment. That is left on its waypoint too. `ascentMbar` is what the ascent uses.
 */
function reserveNote(
  cyl: Cylinder,
  dive: Dive,
  lastBottom: DiveDataPoint | undefined,
  ascentMbar: number,
): string {
  const endNote = `(end pressure &lt;= ${inPressure(MIN_CYLINDER_PRESSURE)})`;
  const warn = (text: string): string => `<br/>\n&nbsp;&mdash; ${warning(`${text} ${endNote}!`)}`;
  if (cyl.end <= MIN_CYLINDER_PRESSURE) {
    return warn('this is more gas than available in the specified cylinder');
  }
  const reserve = (cyl.end - MIN_CYLINDER_PRESSURE) / 1000.0;
  if ((reserve * cyl.size) / gasCompressibilityFactor(cyl.gasmix, reserve) < cyl.decoGasUsed) {
    return warn('not enough reserve for gas sharing on ascent');
  }
  if (!lastBottom) return '';

  const factor = prefs.sacfactor / 100.0;
  const volume = lrint(
    factor * prefs.problemsolvingtime * prefs.bottomsac * depthToBar(dive, lastBottom.depth) +
      factor * cyl.decoGasUsed,
  );
  lastBottom.minimumGas = lrint(isothermalPressure(cyl.gasmix, 1.0, volume, cyl.size) * 1000);
  if (cyl.start - MIN_CYLINDER_PRESSURE <= lastBottom.minimumGas) {
    return warn('not enough gas for problem solving and ascent at end of dive');
  }
  const spare = getPressureUnits(lrint(cyl.end + ascentMbar - lastBottom.minimumGas));
  const depth = getDepthUnits(lastBottom.depth);
  return (
    `<br/>\n&nbsp;&mdash; <span style='color: ${spare.value > 0 ? 'green' : 'red'};'>` +
    `Minimum gas</span> (based on ${formatFixed(factor, 1)}xSAC/` +
    `+${prefs.problemsolvingtime}min@${formatFixed(depth.value, 0)}${depth.unit}): ` +
    `${inVolume(volume)}/${inPressure(lastBottom.minimumGas)}` +
    `<span style='color: ${spare.value > 0 ? 'grey' : 'indianred'};'>` +
    `/&Delta;:${signed(spare.value, 0)}${spare.unit}</span>`
  );
}

/** Too much or too little oxygen at a waypoint. Not on a closed loop, which controls it. */
function po2Warnings(plan: DivePlan, dive: Dive): string {
  const dc = dive.dcs[0];
  if (dc.divemode === DiveMode.CCR) return '';
  const loop = new DivemodeLoop(dc);
  let out = '';
  for (const dp of plan.dp) {
    if (dp.time === 0) continue;
    const mix = getCylinder(dive, dp.cylinderid).gasmix;
    const [divemode] = loop.at(dp.time);
    const atm = depthToAtm(dive, dp.depth);
    const po2 = divemode === DiveMode.OC ? 0.0 : (atm * mix.o2) / 1000.0;
    const { o2 } = fillPressures(atm, mix, po2, divemode);
    const isHigh = o2 > (dp.entered ? prefs.bottompo2 : prefs.decopo2) / 1000.0;
    if (!isHigh && o2 >= 0.16) continue;
    const depth = getDepthUnits(dp.depth);
    if (!out) out = isHigh ? '<div>\n' : '<div>';
    out +=
      warning(
        `${isHigh ? 'high' : 'low'} pO₂ value ${formatFixed(o2, 3)} bar at ` +
          `${minutesAndSeconds(dp.time)} with gas ${gasName(mix)} at depth ` +
          `${formatFixed(depth.value, depth.frac)} ${depth.unit}!`,
      ) + '<br/>\n';
  }
  return out && `${out}</div>\n`;
}
