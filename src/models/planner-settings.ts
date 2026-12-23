// AI-generated (Claude)
// The planner's settings: what the legacy app's setup page has
// (qml/DivePlannerSetup.qml), persisted in settings.json.
//
// Kept in the core's own units, so a unit switch loses nothing. The screens are
// drawn from PLANNER_SETTING_SECTIONS below, one table for the SwiftUI form and the
// Compose one, so a setting is added in one place.

import type { PlanSettingsInput } from './index';
import { PlanDecoMode } from './index';
import { defaultsOf, field, flag, readFields, whole, type ValuesOf } from './settings-schema';
import { unitStepper, type StepRange, type UnitStepper } from './unit-stepper';
import { coreUnits, type Units } from './units';
import { t } from '@/i18n';
import type en from '@/i18n/locales/en';

const DECO_MODES = [PlanDecoMode.Buehlmann, PlanDecoMode.Recreational, PlanDecoMode.VpmB];

/**
 * What the bindings accept, so that no file leaves a plan they refuse with no way to fix it
 * from the screen. The defaults are default_prefs' in core/pref.cpp, except what the
 * comments say.
 */
const PLANNER_FIELDS = {
  decoMode: field<PlanDecoMode>(PlanDecoMode.Buehlmann, (raw) =>
    DECO_MODES.includes(raw as PlanDecoMode) ? (raw as PlanDecoMode) : PlanDecoMode.Buehlmann,
  ),
  /** Null: follow the gradient factors of Settings, as the legacy planner does on opening. */
  gfLow: whole<number | null>(null, 1, 150),
  gfHigh: whole<number | null>(null, 1, 150),
  // Upstream's default is +3 for a logged dive's display; its planner tests use 0.
  vpmbConservatism: whole(3, 0, 4),
  /** All rates in mm/s. */
  ascrate75: whole(150, 1, 2000),
  ascrate50: whole(150, 1, 2000),
  ascratestops: whole(150, 1, 2000),
  ascratelast6m: whole(150, 1, 2000),
  descrate: whole(300, 1, 2000),
  // On, unlike the core. Off, a one-level plan descends for the whole of its time,
  // which no diver asks for: the desktop's default plan works around it with a first point.
  dropStone: flag(true),
  lastStop6m: flag(false),
  o2Breaks: flag(false),
  switchAtRequiredStop: flag(false),
  minSwitchSec: whole(60, 0, 600),
  surfaceSegmentSec: whole(0, 0, 3600),
  surfacePressureMbar: whole(1013, 689, 1100),
  reserveGasMbar: whole(40000, 0, 300000),
  safetyStop: flag(true),
  bottomSacMl: whole(20000, 100, 100000),
  decoSacMl: whole(17000, 100, 100000),
  /** In percent: 400 is a factor of 4.0. */
  sacFactor: whole(400, 100, 990),
  problemSolvingMin: whole(4, 0, 30),
  bottomPo2Mbar: whole(1400, 100, 2500),
  decoPo2Mbar: whole(1600, 100, 2500),
  defaultSetpointMbar: whole(1100, 160, 2000),
  bestMixEndMm: whole(30000, 1000, 100000),
  o2Narcotic: flag(true),
  doBailout: flag(false),
  displayRuntime: flag(true),
  displayDuration: flag(true),
  displayTransitions: flag(true),
  verbatim: flag(false),
  displayVariations: flag(false),
  // On, unlike the core: the isobaric counterdiffusion warning depends on it.
  showIcd: flag(true),
};

export type PlannerSettings = ValuesOf<typeof PLANNER_FIELDS>;

export const DEFAULT_PLANNER_SETTINGS: PlannerSettings = defaultsOf(PLANNER_FIELDS);

export function parsePlannerSettings(raw: unknown): PlannerSettings {
  return readFields(PLANNER_FIELDS, raw);
}

/** The planner's arguments the settings hold. Gradient factors resolved by the caller. */
export function plannerSettingsInput(
  settings: PlannerSettings,
  units: Units,
  gf: { gfLow: number; gfHigh: number },
): PlanSettingsInput {
  const { gfLow, gfHigh, surfacePressureMbar: _pressure, ...rest } = settings;
  const low = gfLow ?? gf.gfLow;
  return {
    ...rest,
    units: coreUnits(units),
    gfLow: low,
    // A low above a high means nothing to the model; the bindings refuse it.
    gfHigh: Math.max(low, gfHigh ?? gf.gfHigh),
  };
}

// --- Rates -------------------------------------------------------------------

/** unit_factor() in the Qt model: mm/s per m/min or ft/min. */
function rateFactor(units: Units): number {
  return units.depth === 'ft' ? 304.8 / 60 : 1000 / 60;
}

export function rateValue(mmPerSec: number, units: Units): number {
  return Math.round(mmPerSec / rateFactor(units));
}

export function rateFromValue(value: number, units: Units): number {
  return Math.round(value * rateFactor(units));
}

// --- The table the screens draw --------------------------------------------

export type StepperSetting = {
  kind: 'stepper';
  key: string;
  readonly label: string;
  /** The value in the unit shown, which is what the stepper moves. */
  value: (settings: PlannerSettings, units: Units, gf: { gfLow: number; gfHigh: number }) => number;
  format: (value: number, units: Units) => string;
  range: (units: Units) => StepRange;
  patch: (value: number, units: Units) => Partial<PlannerSettings>;
  visible?: (settings: PlannerSettings) => boolean;
};

export type ToggleSetting = {
  kind: 'toggle';
  key: keyof PlannerSettings;
  readonly label: string;
  visible?: (settings: PlannerSettings) => boolean;
};

export type PlannerSetting = StepperSetting | ToggleSetting;

export type PlannerSettingSection = {
  readonly title: string;
  readonly footer?: string | ((settings: PlannerSettings) => string | undefined);
  settings: PlannerSetting[];
};

type NumericKey = {
  [K in keyof PlannerSettings]: PlannerSettings[K] extends number ? K : never;
}[keyof PlannerSettings] &
  SettingLabelKey;

function rate(key: NumericKey, visible?: StepperSetting['visible']): StepperSetting {
  return {
    kind: 'stepper',
    key,
    get label() {
      return settingLabel(key);
    },
    visible,
    value: (s, units) => rateValue(s[key] as number, units),
    format: (value, units) => `${value} ${units.depth}/min`,
    range: (units) => (units.depth === 'ft' ? { min: 1, max: 99, step: 5 } : { min: 1, max: 99, step: 1 }),
    patch: (value, units) => ({ [key]: rateFromValue(value, units) }),
  };
}

function plain(
  key: NumericKey,
  range: StepRange,
  format: (value: number) => string,
  visible?: StepperSetting['visible'],
  scale = 1,
): StepperSetting {
  return {
    kind: 'stepper',
    key,
    get label() {
      return settingLabel(key);
    },
    visible,
    value: (s) => (s[key] as number) / scale,
    format,
    range: () => range,
    patch: (value) => ({ [key]: Math.round(value * scale) }),
  };
}

/** A figure of the quantity `stepper` is for. */
function measured(
  key: NumericKey,
  stepper: UnitStepper,
  visible?: StepperSetting['visible'],
): StepperSetting {
  return {
    kind: 'stepper',
    key,
    get label() {
      return settingLabel(key);
    },
    visible,
    value: (s, units) => stepper.value(s[key] as number, units),
    format: stepper.format,
    range: stepper.range,
    patch: (value, units) => ({ [key]: stepper.raw(value, units) }),
  };
}

const SAC = unitStepper(
  'volume',
  { l: { min: 1, max: 85, step: 1 }, cuft: { min: 0.1, max: 3, step: 0.05 } },
  { per: '/min' },
);
const RESERVE = unitStepper('pressure', {
  bar: { min: 1, max: 99, step: 1 },
  psi: { min: 50, max: 1500, step: 50 },
});
const BEST_MIX_END = unitStepper('depth', {
  m: { min: 3, max: 99, step: 1 },
  ft: { min: 10, max: 300, step: 5 },
});

function toggle(key: keyof PlannerSettings & SettingLabelKey, visible?: ToggleSetting['visible']): ToggleSetting {
  return {
    kind: 'toggle',
    key,
    get label() {
      return settingLabel(key);
    },
    visible,
  };
}

function po2(key: NumericKey, range: StepRange) {
  return plain(key, range, (value) => `${value.toFixed(2)} bar`, undefined, 1000);
}

const isBuehlmann = (s: PlannerSettings) => s.decoMode === PlanDecoMode.Buehlmann;
const isVpmb = (s: PlannerSettings) => s.decoMode === PlanDecoMode.VpmB;
const isRecreational = (s: PlannerSettings) => s.decoMode === PlanDecoMode.Recreational;
const isDeco = (s: PlannerSettings) => s.decoMode !== PlanDecoMode.Recreational;

/** A setting's row label, by its key. */
function settingLabel(key: SettingLabelKey): string {
  return t(`plannerSettings.label.${key}`);
}

type SettingLabelKey = keyof typeof en.plannerSettings.label;

export const DECO_MODE_OPTIONS: readonly { value: PlanDecoMode; readonly label: string }[] = [
  { value: PlanDecoMode.Buehlmann, label: 'Bühlmann' },
  { value: PlanDecoMode.VpmB, label: 'VPM-B' },
  {
    value: PlanDecoMode.Recreational,
    get label() {
      return t('plannerSettings.recreational');
    },
  },
];

/** Everything DivePlannerSetup.qml offers, in the order a diver thinks of it. */
export const PLANNER_SETTING_SECTIONS: readonly PlannerSettingSection[] = [
  {
    get title() {
      return t('plannerSettings.section.decompression');
    },
    footer: (s) => (isRecreational(s) ? t('plannerSettings.footer.recreational') : undefined),
    settings: [
      {
        kind: 'stepper',
        key: 'gfLow',
        get label() {
          return settingLabel('gfLow');
        },
        visible: isBuehlmann,
        value: (s, _system, gf) => s.gfLow ?? gf.gfLow,
        format: (value) => `${value}%`,
        range: () => ({ min: 1, max: 150, step: 1 }),
        patch: (value) => ({ gfLow: value }),
      },
      {
        kind: 'stepper',
        key: 'gfHigh',
        get label() {
          return settingLabel('gfHigh');
        },
        visible: isBuehlmann,
        value: (s, _system, gf) => s.gfHigh ?? gf.gfHigh,
        format: (value) => `${value}%`,
        range: () => ({ min: 1, max: 150, step: 1 }),
        patch: (value) => ({ gfHigh: value }),
      },
      plain(
        'vpmbConservatism',
        { min: 0, max: 4, step: 1 },
        (value) => (value === 0 ? t('plannerSettings.nominal') : `+${value}`),
        isVpmb,
      ),
      measured('reserveGasMbar', RESERVE, isRecreational),
      toggle('safetyStop', isRecreational),
    ],
  },
  {
    get title() {
      return t('plannerSettings.section.ascent');
    },
    get footer() {
      return t('plannerSettings.footer.ascent');
    },
    settings: [
      rate('ascrate75'),
      rate('ascrate50'),
      rate('ascratestops'),
      rate('ascratelast6m'),
    ],
  },
  {
    get title() {
      return t('plannerSettings.section.descent');
    },
    get footer() {
      return t('plannerSettings.footer.descent');
    },
    settings: [
      toggle('dropStone'),
      rate('descrate', (s) => s.dropStone),
    ],
  },
  {
    get title() {
      return t('plannerSettings.section.stops');
    },
    settings: [
      toggle('lastStop6m', isDeco),
      toggle('o2Breaks', isDeco),
      toggle('switchAtRequiredStop', isDeco),
      plain(
        'minSwitchSec',
        { min: 0, max: 4, step: 1 },
        (value) => `${value} min`,
        isDeco,
        60,
      ),
      plain('surfaceSegmentSec', { min: 0, max: 60, step: 1 }, (value) => `${value} min`, undefined, 60),
    ],
  },
  {
    get title() {
      return t('plannerSettings.section.gas');
    },
    get footer() {
      return t('plannerSettings.footer.gas');
    },
    settings: [
      measured('bottomSacMl', SAC),
      measured('decoSacMl', SAC),
      plain('sacFactor', { min: 1, max: 9.9, step: 0.1 }, (value) => value.toFixed(1), undefined, 100),
      plain('problemSolvingMin', { min: 1, max: 9, step: 1 }, (value) => `${value} min`),
      po2('bottomPo2Mbar', { min: 1, max: 2, step: 0.05 }),
      po2('decoPo2Mbar', { min: 1, max: 2, step: 0.05 }),
      po2('defaultSetpointMbar', { min: 0.2, max: 2, step: 0.05 }),
      measured('bestMixEndMm', BEST_MIX_END),
      toggle('o2Narcotic'),
    ],
  },
  {
    get title() {
      return t('plannerSettings.section.notes');
    },
    settings: [
      toggle('displayRuntime'),
      toggle('displayDuration'),
      toggle('displayTransitions'),
      toggle('verbatim'),
      toggle('displayVariations', isDeco),
      toggle('showIcd'),
    ],
  },
];

/** Moves a stepper's value by hand-picked floating steps without collecting float dust. */
export function snapToStep(value: number, range: StepRange): number {
  const snapped = Math.round(value / range.step) * range.step;
  const clamped = Math.min(range.max, Math.max(range.min, snapped));
  return Number(clamped.toFixed(2));
}
