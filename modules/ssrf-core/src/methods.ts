// AI-generated (Claude)
// What every method of the core's one entry point answers.
//
// The one place this is said in TypeScript: the wrappers (api.ts) take their types from
// here. The C++ side is the table in cpp/bindings/api.cpp. tests/contract.test.ts holds
// the two together: the names are the same, a reply has the fields its type says, no fewer
// and no more, and what changes the log goes through `write`.

import type {
  BleScanStatus,
  Cylinder,
  CsvExportResult,
  DeleteDiveResult,
  Dive,
  DiveSite,
  DiveSummary,
  DiveComputerVendor,
  DownloadStatus,
  HistoryState,
  HistoryStepResult,
  ImportResult,
  LoadResult,
  NitroxPlan,
  GasInfo,
  PlannerOptions,
  PlannerSurface,
  PlanResult,
  SavePlanResult,
  PlotInfo,
  MergePair,
  MergePreview,
  MergeResult,
  SaveResult,
  SharedDive,
  StatsChartResult,
  StatsSummary,
  SurfaceGfSeries,
  RemoveFromTripResult,
  Trip,
  UngroupResult,
} from './SsrfCore.types';

/** `{}`: the call worked, and there is nothing to say about it. */
type Nothing = Record<string, never>;

export type CoreReplies = {
  addDive: Dive;
  addDivesToTrip: Trip;
  addSharedDive: Dive;
  bleScanStart: Nothing;
  bleScanStatus: BleScanStatus;
  bleScanStop: Nothing;
  clear: Nothing;
  clearHistory: HistoryState;
  configure: { xsltDir: string; dataDir: string };
  createTrip: Trip;
  dcDownloadAccept: ImportResult;
  dcDownloadCancel: Nothing;
  dcDownloadDiscard: Nothing;
  dcDownloadStart: Nothing;
  dcDownloadStatus: DownloadStatus;
  dcListComputers: DiveComputerVendor[];
  defaultCylinder: Cylinder | null;
  deleteDive: DeleteDiveResult;
  deleteDiveSite: { sites: number };
  exportDiveCSV: CsvExportResult;
  exportSharedDive: { path: string };
  gasInfo: GasInfo;
  getDive: Dive;
  getProfile: PlotInfo;
  getStatistics: StatsSummary;
  historyState: HistoryState;
  importFile: ImportResult;
  listDiveSites: DiveSite[];
  listDives: DiveSummary[];
  listMergePairs: MergePair[];
  listSampleHashes: { id: number; hash: string }[];
  listTrips: Trip[];
  loadFromXML: LoadResult;
  localPhotoLinks: string[];
  makeFirstDiveComputer: Dive;
  mergeDives: MergeResult;
  nitroxPlan: NitroxPlan;
  planDive: PlanResult;
  plannerOptions: PlannerOptions;
  plannerSurface: PlannerSurface;
  previewDive: Dive;
  previewMerge: MergePreview;
  previewNewDive: Dive;
  previewSharedDive: Dive;
  primeHistory: Nothing;
  promotePhotoLinks: number;
  readSharedDive: SharedDive | null;
  redo: HistoryStepResult;
  removeDivesFromTrip: RemoveFromTripResult;
  replaceLogbook: LoadResult;
  savePlan: SavePlanResult;
  saveToXML: SaveResult;
  statsChart: StatsChartResult;
  surfaceGf: SurfaceGfSeries;
  undo: HistoryStepResult;
  ungroupDives: UngroupResult;
  updateDive: Dive;
  updateDives: Dive[];
  updateTrip: Trip;
  upsertDiveSite: { uuid: number };
};

export type CoreMethod = keyof CoreReplies;
