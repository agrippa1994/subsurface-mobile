// AI-generated (Claude)
// Units and preferences the app hands over, the native module itself, and its errors.

/**
 * The core's `prefs.units` for one call, one unit per quantity (core/units.h,
 * `struct units`). Only the calls whose output the core formats itself take
 * it: planner notes, statistics chart labels and the CSV stylesheets.
 */
export type CoreUnitsInput = {
  depth: 'm' | 'ft';
  pressure: 'bar' | 'psi';
  volume: 'l' | 'cuft';
  temperature: 'C' | 'F';
  weight: 'kg' | 'lbs';
};

/**
 * App preferences the core reads itself, set with `configurePreferences`. Each is
 * applied when present and left as it was when absent.
 */
export type CorePreferences = {
  /** The device region's twelve short month names, January first. */
  monthNames?: string[];
  /**
   * The core's `default_cylinder`: a cylinder type's name from the tank table
   * (`plannerOptions().tanks`), or "" for none. New dives, the planner's
   * cylinders and downloaded dives whose computer gave no size start from it.
   */
  defaultCylinder?: string;
};

/** Thrown by every wrapper in index.ts when the core reports failure. */
export class SsrfCoreError extends Error {
  /** Messages the core routed through report_error during the call. */
  readonly coreErrors: string[];

  constructor(message: string, coreErrors: string[] = []) {
    super(message);
    this.name = 'SsrfCoreError';
    this.coreErrors = coreErrors;
  }
}

/** Thrown by a change that is asked for while the logbook is being replaced. */
export class LogbookLockedError extends Error {}
