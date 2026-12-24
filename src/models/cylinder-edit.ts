// AI-generated (Claude)
// Presentation model of the cylinder editor.
//
// Pure functions only - no React, no native module. Cylinder sizes and
// pressures cross the boundary in the core's integer units (millilitres,
// millibar) and a permille gas mix, while what the diver types is litres or
// cubic feet, bar or psi, and whole percents. All of that conversion happens
// here, exactly once, so the editor binds to plain strings.
//
// Fields are kept as text rather than numbers on purpose, see unit-input.ts.
//
// The SAC rate is deliberately *not* computed here. It follows from cylinder
// size, start/end pressure and gas compressibility (`cylinder_t::gas_volume`,
// `calculate_sac` in core/divelist.cpp); reimplementing that in TypeScript
// would be a second version of core physics that could disagree with the file.
// The editor asks the module instead, through `previewDive`.

import type { Cylinder, CylinderPatch, Dive } from './index';
import { CylinderUse } from './index';
import { buildRowPatches, type RowField } from './row-patches';
import { parseNumberInput, parseUnitInput, plainNumber, unitInputText } from './unit-input';
import { formatPressure, formatVolume, inUnit, type Units } from './units';
import { t } from '@/i18n';

/**
 * One row of the cylinder editor.
 *
 * `sourceIndex` is the cylinder's position in the dive's current list, or null
 * for a cylinder the user has just added. The bindings use it to tell a kept
 * cylinder from a new one (dive-edit.cpp, `apply_cylinders`), which is what makes a
 * row simply removed from the list mean "delete this cylinder".
 */
export type CylinderDraft = {
  /** Stable across edits, so React rows do not lose focus. Not sent. */
  key: string;
  sourceIndex: number | null;
  description: string;
  /** Litres or cubic feet, per the unit system the draft was built with. */
  sizeText: string;
  /** Bar or psi. */
  workingPressureText: string;
  /** Whole percent. Empty means air, which is the core's 0 sentinel. */
  o2Text: string;
  heText: string;
  startText: string;
  endText: string;
  use: CylinderUse;
  /**
   * The samples or gas-switch events refer to this cylinder, so it cannot be
   * removed. Carried from `Cylinder.used`; a new row is never used.
   */
  used: boolean;
};

let nextKey = 0;

function makeKey(): string {
  nextKey += 1;
  return `cyl-${nextKey}`;
}

// --- Draft <-> core units --------------------------------------------------

export function cylinderDraftFrom(
  cylinder: Cylinder,
  sourceIndex: number,
  units: Units
): CylinderDraft {
  return {
    key: makeKey(),
    sourceIndex,
    description: cylinder.description,
    sizeText: unitInputText('volume', cylinder.sizeMl, units),
    workingPressureText: unitInputText('pressure', cylinder.workingPressureMbar, units),
    // The raw permille is shown, sentinel and all: a cylinder the file spells
    // as air must stay air, not become a literal 20.9% nitrox on the next save.
    o2Text: percentText(cylinder.gasmix.o2Permille),
    heText: percentText(cylinder.gasmix.hePermille),
    startText: unitInputText('pressure', cylinder.startMbar || cylinder.sampleStartMbar, units),
    endText: unitInputText('pressure', cylinder.endMbar || cylinder.sampleEndMbar, units),
    use: cylinder.use,
    used: cylinder.used,
  };
}

export function cylinderDraftsFrom(dive: Pick<Dive, 'cylinders'>, units: Units): CylinderDraft[] {
  return dive.cylinders.map((cylinder, index) => cylinderDraftFrom(cylinder, index, units));
}

/**
 * A new cylinder row. From `template`, the core's new cylinder with the default
 * cylinder set (`defaultCylinder()` in the module: size, working pressure, filled
 * to it, air), when the diver chose one in Settings; blank otherwise, rather than
 * a guessed AL80 that would silently change the SAC the diver is looking at.
 */
export function newCylinderDraft(template?: Cylinder | null, units?: Units): CylinderDraft {
  if (template && units) {
    return { ...cylinderDraftFrom(template, 0, units), key: makeKey(), sourceIndex: null, endText: '', used: false };
  }
  return {
    key: makeKey(),
    sourceIndex: null,
    description: '',
    sizeText: '',
    workingPressureText: '',
    o2Text: '',
    heText: '',
    startText: '',
    endText: '',
    use: CylinderUse.OcGas,
    used: false,
  };
}

/** What a gas-fraction field is seeded with. Empty for the 0 that means air. */
function percentText(permille: number): string {
  return permille === 0 ? '' : plainNumber(permille / 10, 1);
}

/** Permille for a gas-fraction field, which is entered in whole percent. */
export function parseFractionInput(text: string): number | null | undefined {
  const value = parseNumberInput(text);
  if (value === null || value === undefined) {
    return value;
  }
  return value > 100 ? null : Math.round(value * 10);
}

// --- Validation ------------------------------------------------------------

/** Per-row messages, keyed by the draft's `key`. Empty when everything parses. */
export type CylinderErrors = Record<string, string>;

/**
 * What the editor refuses to save. Only the mistakes that would put a wrong
 * number in the logbook: a pressure that is not a number, a mix over 100%, an
 * end pressure above the start. A missing size or pressure is not an error -
 * plenty of dives are logged without one.
 */
export function validateCylinderDrafts(
  drafts: readonly CylinderDraft[],
  units: Units
): CylinderErrors {
  const errors: CylinderErrors = {};
  for (const draft of drafts) {
    const message = validateCylinderDraft(draft, units);
    if (message !== null) {
      errors[draft.key] = message;
    }
  }
  return errors;
}

function validateCylinderDraft(draft: CylinderDraft, units: Units): string | null {
  const size = parseUnitInput('volume', draft.sizeText, units);
  if (size === null) {
    return t('equipment.cylinder.sizeInvalid');
  }
  const working = parseUnitInput('pressure', draft.workingPressureText, units);
  if (working === null) {
    return t('equipment.cylinder.workingPressureInvalid');
  }
  const start = parseUnitInput('pressure', draft.startText, units);
  if (start === null) {
    return t('equipment.cylinder.startInvalid');
  }
  const end = parseUnitInput('pressure', draft.endText, units);
  if (end === null) {
    return t('equipment.cylinder.endInvalid');
  }
  const o2 = parseFractionInput(draft.o2Text);
  if (o2 === null) {
    return t('equipment.cylinder.o2Invalid');
  }
  const he = parseFractionInput(draft.heText);
  if (he === null) {
    return t('equipment.cylinder.heInvalid');
  }
  if ((o2 ?? 0) + (he ?? 0) > 1000) {
    return t('equipment.cylinder.mixTooRich');
  }
  if (start !== undefined && end !== undefined && end > start) {
    return t('equipment.cylinder.endAboveStart');
  }
  return null;
}

// --- Patch building --------------------------------------------------------

const fieldsIn = (units: Units): RowField<CylinderDraft, CylinderPatch>[] => {
  const pressure = (text: string) => parseUnitInput('pressure', text, units) ?? 0;
  return [
    {
      shown: (d) => d.description.trim(),
      patch: (d) => ({ description: d.description.trim() }),
    },
    {
      shown: (d) => d.sizeText,
      patch: (d) => ({ sizeMl: parseUnitInput('volume', d.sizeText, units) ?? 0 }),
    },
    {
      shown: (d) => d.workingPressureText,
      patch: (d) => ({ workingPressureMbar: pressure(d.workingPressureText) }),
    },
    { shown: (d) => d.o2Text, patch: (d) => ({ o2Permille: parseFractionInput(d.o2Text) ?? 0 }) },
    { shown: (d) => d.heText, patch: (d) => ({ hePermille: parseFractionInput(d.heText) ?? 0 }) },
    { shown: (d) => d.startText, patch: (d) => ({ startMbar: pressure(d.startText) }) },
    { shown: (d) => d.endText, patch: (d) => ({ endMbar: pressure(d.endText) }) },
    { shown: (d) => d.use, patch: (d) => ({ use: d.use }) },
  ];
};

/**
 * The `cylinders` key of a dive patch, or null when nothing about them changed, so that
 * the SAC is not worked out again either. See `buildRowPatches`.
 */
export function buildCylinderPatches(
  dive: Pick<Dive, 'cylinders'>,
  drafts: readonly CylinderDraft[],
  units: Units,
): CylinderPatch[] | null {
  return buildRowPatches<Cylinder, CylinderDraft, CylinderPatch>(
    dive.cylinders,
    drafts,
    (cylinder, index) => cylinderDraftFrom(cylinder, index, units),
    fieldsIn(units),
  );
}

/** One choice of the default cylinder setting: the core's tank table, plus none. */
export type DefaultCylinderOption = { value: string; label: string };

/**
 * The default cylinder's choices: none, then the core's tank table in its own
 * order (`plannerOptions().tanks`), each with its size and working pressure in
 * the diver's units, so "AL80" and "12l 232 bar" read alike.
 */
export function defaultCylinderOptions(
  tanks: readonly { name: string; sizeMl: number; workingPressureMbar: number }[],
  units: Units,
): DefaultCylinderOption[] {
  return [
    { value: '', label: t('equipment.cylinder.none') },
    ...tanks.map((tank) => ({
      value: tank.name,
      label:
        tank.sizeMl > 0 && tank.workingPressureMbar > 0
          ? `${tank.name} (${tankSize(tank.sizeMl, tank.workingPressureMbar, units)}, ${formatPressure(tank.workingPressureMbar, units)})`
          : tank.name,
    })),
  ];
}

/**
 * A tank's size as divers name it: water volume in litres, but in cubic feet the
 * gas it holds at its working pressure - an AL80 is 80 cuft, not 0.4. The ideal
 * gas figure, which is what the type names themselves are rounded from.
 */
function tankSize(sizeMl: number, workingPressureMbar: number, units: Units): string {
  if (units.volume !== 'cuft') {
    return formatVolume(sizeMl, units);
  }
  const atm = workingPressureMbar / 1013.25;
  return `${Math.round(inUnit('volume', sizeMl, units) * atm)} cuft`;
}
