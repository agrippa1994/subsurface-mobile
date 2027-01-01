// AI-generated (Claude)
// What a method of the core's API is, said once: its name, what it does to the logbook, and the
// function that runs it. Port of bindings/methods.h and of the table in bindings/api.cpp. In
// the order the documentation has them (API.md). A new method is one row here, one line
// in methods.ts and a function in ../../api.ts.

import type { CoreMethod } from '../../methods';
import type { Args } from './args';
import { configure, defaultCylinderJson } from './configuration';
import { exportDiveCsv } from './csv-export';
import { addDive, previewDive, previewNewDive, updateDives } from './dive-edit';
import { deleteDive, getDive, listDives } from './dive-list';
import {
  bleScanStart,
  bleScanStatus,
  bleScanStop,
  dcDownloadCancel,
  dcDownloadDiscard,
  dcDownloadStart,
  dcDownloadStatus,
  dcListComputers,
} from './download';
import type { EditStep } from './edit-step';
import { historyClear, historyPrime, historyRedo, historyState, historyUndo } from './history';
import { acceptDownload, importFile } from './import';
import { clearLogbook, loadFromXml, replaceLogbook, saveToXml } from './logbook-io';
import { getStatistics, getStatsChart } from './logbook-stats';
import { listMergePairs, makeFirstDiveComputer, mergeDives, previewMerge } from './merge';
import { nitroxPlan } from './nitrox';
import { localPhotoLinks, promotePhotoLinks } from './pictures';
import { gasInfo, planDive, plannerOptions, plannerSurface, savePlan } from './planner';
import { getProfile, listSampleHashes } from './profile-plot';
import { addSharedDive, exportSharedDive, previewSharedDive, readSharedDive } from './share';
import { deleteDiveSite, listDiveSites, upsertDiveSite } from './sites';
import { surfaceGf } from './surface-gf';
import {
  addDivesToTrip,
  createTrip,
  listTrips,
  removeDivesFromTrip,
  ungroupDives,
  updateTrip,
} from './trips';

/**
 * - `reads` leaves the log, and what a save would write, as they are.
 * - `edits` changes the log: a step of the undo history if the log came out different.
 * - `replaces` puts another log in place of this one, whose history goes, also if that fails.
 * - `exchanges` does the same, but a failure leaves this log and its history as they were.
 * - `steps` acts on the history, and does its own bookkeeping (history.ts).
 */
export type Effect = 'reads' | 'edits' | 'replaces' | 'exchanges' | 'steps';

/** The reply, or the steps to it if it takes long (steps.ts). */
type Reply = unknown;

export type Method =
  | { name: CoreMethod; effect: Exclude<Effect, 'edits'>; run: (args: Args) => Reply }
  // An edit says what it changes (edit-step.ts).
  | { name: CoreMethod; effect: 'edits'; edit: (args: Args, step: EditStep) => Reply };

type Table = Record<CoreMethod, [Exclude<Effect, 'edits'>, (args: Args) => Reply] | EditFunction>;
type EditFunction = (args: Args, step: EditStep) => Reply;

// A row without an effect is an edit.
const table: Table = {
  // The log and its file
  loadFromXML: ['replaces', loadFromXml],
  replaceLogbook: ['exchanges', replaceLogbook],
  saveToXML: ['reads', saveToXml],
  clear: ['replaces', clearLogbook],
  exportDiveCSV: ['reads', exportDiveCsv],
  importFile,
  exportSharedDive: ['reads', exportSharedDive],
  readSharedDive: ['reads', readSharedDive],
  previewSharedDive: ['reads', previewSharedDive],
  addSharedDive,
  configure: ['reads', configure],

  // Reads
  listDives: ['reads', listDives],
  getDive: ['reads', getDive],
  getProfile: ['reads', getProfile],
  listSampleHashes: ['reads', listSampleHashes],
  localPhotoLinks: ['reads', localPhotoLinks],
  getStatistics: ['reads', getStatistics],
  statsChart: ['reads', getStatsChart],
  listDiveSites: ['reads', listDiveSites],
  listTrips: ['reads', listTrips],
  listMergePairs: ['reads', listMergePairs],
  previewMerge: ['reads', previewMerge],
  previewDive: ['reads', previewDive],
  previewNewDive: ['reads', previewNewDive],

  // Calculators
  nitroxPlan: ['reads', nitroxPlan],
  surfaceGf: ['reads', surfaceGf],
  planDive: ['reads', planDive],
  gasInfo: ['reads', gasInfo],
  plannerOptions: ['reads', plannerOptions],
  plannerSurface: ['reads', plannerSurface],
  defaultCylinder: ['reads', defaultCylinderJson],

  // Dives
  addDive,
  savePlan,
  updateDives,
  deleteDive,
  makeFirstDiveComputer,
  mergeDives,
  promotePhotoLinks,

  // Sites and trips
  upsertDiveSite,
  deleteDiveSite,
  createTrip,
  addDivesToTrip,
  removeDivesFromTrip,
  updateTrip,
  ungroupDives,

  // The undo history
  historyState: ['reads', historyState],
  undo: ['steps', historyUndo],
  redo: ['steps', historyRedo],
  clearHistory: ['steps', historyClear],
  primeHistory: ['steps', historyPrime],

  // Dive computers. A download goes into a log of its own until it is accepted.
  dcListComputers: ['reads', dcListComputers],
  dcDownloadStart: ['reads', dcDownloadStart],
  dcDownloadStatus: ['reads', dcDownloadStatus],
  dcDownloadCancel: ['reads', dcDownloadCancel],
  dcDownloadAccept: acceptDownload,
  dcDownloadDiscard: ['reads', dcDownloadDiscard],
  bleScanStart: ['reads', bleScanStart],
  bleScanStop: ['reads', bleScanStop],
  bleScanStatus: ['reads', bleScanStatus],
};

export const methods: ReadonlyMap<string, Method> = new Map(
  (Object.entries(table) as [CoreMethod, Table[CoreMethod]][]).map(([name, row]) => [
    name,
    typeof row === 'function'
      ? { name, effect: 'edits', edit: row }
      : { name, effect: row[0], run: row[1] },
  ]),
);
