// AI-generated (Claude)
// Port of bindings/csv-export.cpp: one dive as CSV, in the desktop's three formats.

import { fail } from '../errors';
import { state } from '../model';
import {
  LengthUnit,
  PressureUnit,
  SI_UNITS,
  TemperatureUnit,
  VolumeUnit,
  WeightUnit,
} from '../prefs';
import { profiledataCsv } from '../save-profiledata';
import { saveDivesBuffer } from '../save-xml';
import { readDocument } from '../xml/dom';
import { transformToText } from '../xml/xslt';
import { getString, requireDive, requireString, writeFile, type Args } from './args';
import { applyGradientFactors } from './gradient-factors';
import { unitsFromJson } from './marshal';

const STYLESHEETS: Record<string, string> = {
  // The samples as downloaded from the dive computer.
  details: 'xml2detailscsv.xslt',
  // One row about the dive, without a profile.
  summary: 'xml2summarycsv.xslt',
};

/** One switch per quantity (patches/xslt-0001): each has a unit of its own here. */
function unitParams(args: Args): Record<string, string> {
  const chosen = args.units === undefined ? SI_UNITS : unitsFromJson(args.units, SI_UNITS);
  const given = (imperial: boolean): string => (imperial ? '1' : '0');
  return {
    units: '0',
    unitsDepth: given(chosen.length === LengthUnit.FEET),
    unitsPressure: given(chosen.pressure === PressureUnit.PSI),
    unitsVolume: given(chosen.volume === VolumeUnit.CUFT),
    unitsTemperature: given(chosen.temperature === TemperatureUnit.FAHRENHEIT),
    unitsWeight: given(chosen.weight === WeightUnit.LBS),
  };
}

/**
 * The format `profile` is what the profile is drawn from, so it takes the gradient factors
 * of getProfile(), and always is in the core's own integer units.
 */
export function exportDiveCsv(args: Args): { path: string; format: string } {
  const target = requireDive(args);
  const path = requireString(args, 'path');
  const format = getString(args, 'format', 'details');
  const params = unitParams(args);

  if (format === 'profile') {
    applyGradientFactors(args);
    writeFile(path, profiledataCsv([target]));
  } else if (STYLESHEETS[format]) {
    // The writer knows only how to write the selected dives.
    for (const d of state.log.dives) d.selected = d === target;
    const document = readDocument(saveDivesBuffer(state.log, true, false).join(''));
    if (!document) fail(`failed to write ${path}`);
    writeFile(path, transformToText(STYLESHEETS[format], document, params));
  } else {
    fail(`unknown CSV format '${format}'`);
  }
  return { path, format };
}
