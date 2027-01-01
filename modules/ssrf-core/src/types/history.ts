// AI-generated (Claude)
// The undo history (modules/ssrf-core/src/core/api/history.ts).

/**
 * What a change can be: the edits by their names (modules/ssrf-core/src/core/api/methods-table.ts), but `updateDives` by
 * what it came to, one dive or several, unless whoever called it named a kind of its own.
 * tests/contract.test.ts holds this against the table there.
 */
export const HISTORY_KINDS = [
  'addDive',
  'addDivesToTrip',
  'addSharedDive',
  'bulkEdit',
  'createTrip',
  'dcDownloadAccept',
  'deleteDive',
  'deleteDiveSite',
  'importFile',
  'linkDiveMedia',
  'makeFirstDiveComputer',
  'mergeDives',
  'promotePhotoLinks',
  'removeDivesFromTrip',
  'savePlan',
  'ssiSyncTag',
  'ungroupDives',
  'updateDive',
  'updateTrip',
  'upsertDiveSite',
] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

/**
 * The facts of one change, as the core saw them. Which of the fields are there depends
 * on the kind. Worded by src/models/logbook-history.ts.
 */
export type HistoryEntry = {
  kind: HistoryKind;
  /** Tells entries apart: a label need not be unique. */
  serial: number;
  divesBefore: number;
  divesAfter: number;
  tripsBefore: number;
  tripsAfter: number;
  diveNumber?: number;
  diveSite?: string;
  diveNumbers?: number[];
  diveCount?: number;
  isNew?: boolean;
  siteName?: string;
  siteDives?: number;
  tripLocation?: string;
  /** makeFirstDiveComputer: the model of the computer moved to the front. */
  computerModel?: string;
};

export type HistoryAction = 'none' | 'change' | 'undo' | 'redo' | 'clear';

export type HistoryState = {
  canUndo: boolean;
  canRedo: boolean;
  undo: HistoryEntry | null;
  redo: HistoryEntry | null;
  undoDepth: number;
  redoDepth: number;
  /** What the kept states of the log hold in memory, shared parts counted once. */
  bytes: number;
  /** Counts up with every change to the history. */
  revision: number;
  /** What the last change to the history was. */
  lastAction: HistoryAction;
};

export type HistoryStepResult = {
  /** The change that was undone or redone. */
  entry: HistoryEntry;
  /** False if dive and trip ids could not be put back, so that none can be trusted. */
  idsKept: boolean;
  state: HistoryState;
};
