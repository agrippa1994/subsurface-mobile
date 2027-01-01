// AI-generated (Claude)
// Port of core/pref.{h,cpp}: the preferences the core reads, at the desktop's defaults.
// Left out is what nothing here reads (cloud, proxy, fonts, geocoding).

export enum DecoMode {
  BUEHLMANN,
  RECREATIONAL,
  VPMB,
}

export enum LengthUnit {
  METERS,
  FEET,
}
export enum VolumeUnit {
  LITER,
  CUFT,
}
export enum PressureUnit {
  BAR,
  PSI,
  PASCALS,
}
export enum TemperatureUnit {
  CELSIUS,
  FAHRENHEIT,
  KELVIN,
}
export enum WeightUnit {
  KG,
  LBS,
}
export enum TimeUnit {
  SECONDS,
  MINUTES,
}
export enum DurationUnit {
  MIXED,
  MINUTES_ONLY,
  ALWAYS_HOURS,
}

export type Units = {
  length: LengthUnit;
  volume: VolumeUnit;
  pressure: PressureUnit;
  temperature: TemperatureUnit;
  weight: WeightUnit;
  verticalSpeedTime: TimeUnit;
  durationUnits: DurationUnit;
  showUnitsTable: boolean;
};

export const SI_UNITS: Readonly<Units> = {
  length: LengthUnit.METERS,
  volume: VolumeUnit.LITER,
  pressure: PressureUnit.BAR,
  temperature: TemperatureUnit.CELSIUS,
  weight: WeightUnit.KG,
  verticalSpeedTime: TimeUnit.MINUTES,
  durationUnits: DurationUnit.MIXED,
  showUnitsTable: false,
};

export const IMPERIAL_UNITS: Readonly<Units> = {
  length: LengthUnit.FEET,
  volume: VolumeUnit.CUFT,
  pressure: PressureUnit.PSI,
  temperature: TemperatureUnit.FAHRENHEIT,
  weight: WeightUnit.LBS,
  verticalSpeedTime: TimeUnit.MINUTES,
  durationUnits: DurationUnit.MIXED,
  showUnitsTable: false,
};

export function defaultPrefs() {
  return {
    syncDcTime: false,
    displayInvalidDives: false,
    threeMBasedGrid: false,
    defaultCylinder: '',
    includeUnusedTanks: false,
    displayDefaultTankInfos: true,
    guessTankGasmixes: false,
    /** mbar */
    defaultSetpoint: 1100,
    /** ml per minute */
    o2consumption: 720,
    /** dump ratio times 1000 */
    pscrRatio: 100,
    dateFormat: '',
    dateFormatShort: '',
    timeFormat: '',
    // Planner. Rates in mm per second, pO2 in mbar, SAC in ml per minute, times in seconds.
    ascratelast6m: 150,
    ascratestops: 150,
    ascrate50: 150,
    ascrate75: 150,
    /** mm */
    bestmixend: 30000,
    bottompo2: 1400,
    bottomsac: 20000,
    decopo2: 1600,
    decosac: 17000,
    descrate: 300,
    displayDuration: true,
    displayRuntime: true,
    displayTransitions: true,
    displayVariations: false,
    doo2breaks: false,
    dobailout: false,
    o2narcotic: true,
    dropStoneMode: false,
    /** At 6 m? */
    lastStop: false,
    minSwitchDuration: 60,
    surfaceSegment: 0,
    plannerDecoMode: DecoMode.BUEHLMANN as DecoMode,
    /** minutes */
    problemsolvingtime: 4,
    /** mbar */
    reserveGas: 40000,
    sacfactor: 400,
    safetystop: true,
    switchAtReqStop: false,
    verbatimPlan: false,
    // Profile
    calcalltissues: false,
    calcceiling: false,
    calcceiling3m: false,
    calcndltts: false,
    decoinfo: true,
    dcceiling: true,
    displayDecoMode: DecoMode.BUEHLMANN as DecoMode,
    ead: false,
    gasplotFrac: 0.3,
    gfhigh: 75,
    gflow: 30,
    gfLowAtMaxdepth: false,
    hrgraph: false,
    mod: false,
    modpO2: 1.6,
    percentagegraph: false,
    ppGraphs: {
      po2: false,
      pn2: false,
      phe: false,
      po2ThresholdMin: 0.16,
      po2ThresholdMax: 1.6,
      pn2Threshold: 4.0,
      pheThreshold: 13.0,
    },
    redceiling: false,
    rulerSameGasCylinders: false,
    showCcrSensors: false,
    showCcrSetpoint: false,
    showIcd: false,
    showSac: false,
    showScrOcpo2: false,
    vpmbConservatism: 3,
    allowOcGasAsDiluent: false,
    coordinatesTraditional: true,
    units: { ...SI_UNITS } as Units,
  };
}

export type Preferences = ReturnType<typeof defaultPrefs>;

/** The core's global `prefs`. Changed in place; `restoringPrefs` puts it back. */
export const prefs: Preferences = defaultPrefs();

export function prefDecoMode(inPlanner: boolean): DecoMode {
  return inPlanner ? prefs.plannerDecoMode : prefs.displayDecoMode;
}

/** Runs `work` with `changes`, and leaves the preferences as they were, also if it throws. */
export function withPrefs<T>(changes: Partial<Preferences>, work: () => T): T {
  const before = { ...prefs, ppGraphs: { ...prefs.ppGraphs }, units: { ...prefs.units } };
  Object.assign(prefs, changes);
  try {
    return work();
  } finally {
    Object.assign(prefs, before);
  }
}
