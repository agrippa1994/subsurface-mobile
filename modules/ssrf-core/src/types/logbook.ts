// AI-generated (Claude)
// What the calls on the whole logbook take and answer: files, trips, merging.

import type { CoreUnitsInput } from './core';
import type { Dive, DiveSummary } from './dive';
import type { GradientFactors } from './profile';

export type LoadResult = { dives: number; sites: number; trips: number };

export type SaveResult = { path: string; dives: number };

/**
 * The three CSV flavours of desktop Subsurface's export dialog:
 *
 *  - `details`: the samples as downloaded from the dive computer
 *    ("CSV details", xml2detailscsv.xslt)
 *  - `summary`: one row of dive information, no profile
 *    ("CSV summary", xml2summarycsv.xslt)
 *  - `profile`: the computed profile panel data ("Profile data",
 *    save-profiledata.cpp), in the core's raw integer units
 */
export type CsvFormat = 'details' | 'summary' | 'profile';

export type CsvExportOptions = {
  format: CsvFormat;
  /** Units of `details` and `summary`, one per quantity; `profile` has none. Metric by default. */
  units?: CoreUnitsInput;
  /** Gradient factors `profile` computes the ceiling with, as for getProfile. */
  gf?: GradientFactors;
};

export type CsvExportResult = { path: string; format: CsvFormat };

export type ImportResult = {
  /** Dives new to the logbook. */
  added: number;
  /** Dives the core recognized as ones it already had, merged in place. */
  merged: number;
  /** Documents inside an archive that failed to parse (0 for a single file). */
  failed: number;
  /** Total dives in the logbook after the import. */
  dives: number;
  /** Total dive sites after the import. */
  sites: number;
};

/** A dive another diver shared, as this logbook would take it. Nothing is added yet. */
export type SharedDive = {
  /**
   * Its number is the next one here. Its id is not one the log knows, and neither is its
   * `siteUuid` if the site is new: `siteName` says which it is.
   */
  dive: Dive;
  /** The dives here that took place at the same time. */
  overlaps: DiveSummary[];
};

/** What is left after ungroupDives(): every dive, and no trips at all. */
export type UngroupResult = { dives: number; trips: number };

/** A trip with at least one dive. Its dives carry its id as `tripId`. */
export type Trip = {
  /** Process-local and reassigned on every load, like a dive id. */
  id: number;
  location: string;
  notes: string;
  diveCount: number;
  /** Start of the first dive, in the same wall-clock seconds as `Dive.when`. */
  when: number;
  /** Start of the last dive. Equals `when` for a trip of one dive. */
  lastDiveWhen: number;
};

/** The fields of a trip the user edits. Absent fields are left alone. */
export type TripPatch = {
  location?: string;
  notes?: string;
};

/** What is left after removeDivesFromTrip(). */
export type RemoveFromTripResult = { trips: number };

/** Two neighbouring dives that mergeDives() takes. See merge.cpp, may_merge(). */
export type MergePair = {
  earlierId: number;
  laterId: number;
  /** Time on the surface between them; 0 when they overlap. */
  surfaceIntervalSec: number;
};

/** What mergeDives() would leave behind. Nothing has changed yet. */
export type MergePreview = {
  /** The merged dive. Its id is not one the log knows. */
  dive: Dive;
  surfaceIntervalSec: number;
  /** How many later dives would have their number changed. */
  renumberedDives: number;
};

/** The merged dive's new id, and what the logbook holds now. */
export type MergeResult = { id: number; dives: number; trips: number };

/** What the logbook holds after deleteDive(): the trip count can drop too. */
export type DeleteDiveResult = { dives: number; trips: number };
