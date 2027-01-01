// AI-generated (Claude)
// Port of bindings/configuration.cpp: the preferences the app hands to the core.

import type { Cylinder } from '../../SsrfCore.types';
import { createNewCylinder, getTankInfo, resetTankInfoTable } from '../equipment';
import { fail } from '../errors';
import { Dive } from '../model';
import { prefs } from '../prefs';
import { setMonthNames } from '../stats/stats-helpers';
import { asString, getString, has, type Args } from './args';
import { setDownloadDirectory } from './download';
import { newCylinderToJson } from './marshal';

/** By its name in the tank table, which may not have been built yet. "" is none. */
function setDefaultCylinder(name: string): void {
  if (name && !getTankInfo(name)) {
    resetTankInfoTable();
    if (!getTankInfo(name)) fail(`unknown cylinder type '${name}'`);
  }
  prefs.defaultCylinder = name;
}

/**
 * What a new cylinder starts as: the size and working pressure of the default one, filled to
 * it, with air. Null without a default.
 */
export const defaultCylinderJson = (): Cylinder | null =>
  prefs.defaultCylinder ? newCylinderToJson(createNewCylinder(new Dive())) : null;

/**
 * `monthNames`: the twelve short month names of the device's region, January first, for the
 * labels the core writes. `defaultCylinder`: the type new dives, downloaded dives without a
 * size and the planner start from. `dataDir`: where the downloader keeps its files.
 */
export function configure(args: Args): { dataDir: string } {
  const dataDir = getString(args, 'dataDir');
  const given = (key: string): boolean => has(args, key) && args[key] !== null;
  if (!dataDir && !given('monthNames') && !given('defaultCylinder')) {
    fail("missing required argument 'dataDir', 'monthNames' or 'defaultCylinder'");
  }
  if (given('defaultCylinder')) setDefaultCylinder(getString(args, 'defaultCylinder'));
  if (given('monthNames')) {
    const names = args.monthNames;
    if (!Array.isArray(names) || names.length !== 12 || names.some((n) => typeof n !== 'string')) {
      fail("argument 'monthNames' must be an array of 12 strings");
    }
    setMonthNames(names.map(asString));
  }
  if (dataDir) setDownloadDirectory(dataDir);
  return { dataDir };
}
