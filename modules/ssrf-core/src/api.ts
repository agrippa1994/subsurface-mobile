// AI-generated (Claude)
// The core's API, one typed function per method, over whatever carries the call.
//
// The app has two carriers (index.ts): one that answers at once, on the JS thread, and
// one that works in the background. The tests have a third, a pipe to the host binary
// (tests/harness/ssrf-host.ts), so they run these very functions. A function therefore
// hands on what its carrier returns, and says what to make of a reply instead of making
// it: the reply may not be there yet.

import type {
  BleScanStatus,
  CorePreferences,
  Cylinder,
  CsvExportOptions,
  CsvExportResult,
  DeleteDiveResult,
  Dive,
  DivePatch,
  BulkRow,
  DivePicture,
  NewDiveInput,
  DiveSite,
  DiveSiteInput,
  DiveSummary,
  DiveComputerIdentity,
  DiveComputerVendor,
  DownloadOptions,
  DownloadStatus,
  GradientFactors,
  HistoryState,
  HistoryStepResult,
  ImportResult,
  LoadResult,
  NitroxPlan,
  NitroxPlanInput,
  GasInfo,
  GasInfoInput,
  PlanInput,
  PlannerOptions,
  PlannerSurface,
  PlanResult,
  SavePlanResult,
  PlotInfo,
  MergePair,
  MergePreview,
  MergeResult,
  SaveResult,
  StatsChartRequest,
  StatsChartResult,
  StatsFilter,
  StatsSummary,
  SurfaceGfInput,
  SurfaceGfSeries,
  RemoveFromTripResult,
  Trip,
  TripPatch,
  UngroupResult,
} from './SsrfCore.types';
import type { CoreMethod, CoreReplies } from './methods';

/** Runs a method. `read` turns the reply into the result, which is the reply without it. */
export type Carrier = {
  <M extends CoreMethod>(method: M, args?: object): CoreReplies[M];
  <M extends CoreMethod, T>(method: M, args: object, read: (reply: CoreReplies[M]) => T): T;
};

const nothing = () => undefined;

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Buffers cross the JSI boundary as base64 inside the JSON argument object.
// Hand-rolled because React Native has no Buffer and btoa does not take bytes.
function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const chunk = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += BASE64_ALPHABET[(chunk >> 18) & 63];
    out += BASE64_ALPHABET[(chunk >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_ALPHABET[(chunk >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64_ALPHABET[chunk & 63] : '=';
  }
  return out;
}

function sourceArgs(pathOrBuffer: string | ArrayBuffer): Record<string, unknown> {
  return typeof pathOrBuffer === 'string'
    ? { path: pathOrBuffer }
    : { base64: toBase64(pathOrBuffer) };
}

/**
 * `call` is for what leaves the log alone, `write` for what may change it: the app refuses
 * the latter while the logbook is being replaced.
 */
export function createCore(call: Carrier, write: Carrier = call) {
  return {
    // --- Logbook I/O -----------------------------------------------------------

    /** Install a parsed candidate atomically. Git keeps the original bytes. */
    replaceLogbook(source: string, path: string, preserveBytes: boolean): LoadResult {
      return write('replaceLogbook', { source, path, preserveBytes });
    },

    /**
     * Parses an SSRF/XML logbook into the module's in-memory divelog, replacing
     * whatever was loaded before. Dive ids are reassigned on every load.
     */
    loadFromXML(pathOrBuffer: string | ArrayBuffer): LoadResult {
      return write('loadFromXML', sourceArgs(pathOrBuffer));
    },

    /**
     * Serializes the current divelog to `path`. The write is atomic: the core
     * writes `path.tmp` first and renames it into place.
     */
    saveToXML(path: string): SaveResult {
      return write('saveToXML', { path });
    },

    /**
     * Writes one dive to `path` as CSV, in one of the formats desktop Subsurface's
     * export dialog offers. The writers are the core's own, so the file matches a
     * desktop export of the same dive byte for byte. See api.cpp, export_dive_csv().
     */
    exportDiveCSV(
      id: number,
      path: string,
      { format, imperial = false, units, gf }: CsvExportOptions,
    ): CsvExportResult {
      return call('exportDiveCSV', {
        id,
        path,
        format,
        units: imperial ? 1 : 0,
        ...(units ? { unitPrefs: units } : {}),
        ...gf,
      });
    },

    /** Drops the in-memory divelog. */
    clear(): void {
      return write('clear', {}, nothing);
    },

    /**
     * Imports a Suunto DM4 or DM5 database into the current divelog, merging with
     * the dives already loaded. `importFile` handles the same files and everything
     * else besides; this stays for callers that want the format pinned.
     */
    importSuunto(pathOrBuffer: string | ArrayBuffer): ImportResult {
      return write('importSuunto', sourceArgs(pathOrBuffer));
    },

    /**
     * Merges a file of any supported format into the current divelog, keeping the
     * dives already loaded. The format is detected from the contents, not the name:
     *
     *  - a Suunto DM4/DM5 sqlite database (`.db`, `.sql`)
     *  - a zip archive of dive documents (`.sde`, `.dld`, `.zip`)
     *  - XML: SSRF logbooks, and every format the core's XSLT table covers
     *    (Suunto DM4 / DM3 SDM, UDDF, MacDive, DivingLog, ...)
     *
     * Importing the same file twice merges rather than duplicates: the core matches
     * dives it already has, which is what `merged` in the reply counts.
     *
     * Note that this does not save - the caller persists the logbook afterwards.
     */
    importFile(pathOrBuffer: string | ArrayBuffer): ImportResult {
      return write('importFile', sourceArgs(pathOrBuffer));
    },

    /**
     * Points the core at the directory holding the XSLT stylesheets, which is how
     * every non-SSRF XML format is read. The native module does this once by itself
     * with the stylesheets it ships (see `modules/ssrf-core/resources/xslt`); the
     * Node test harness calls it with the submodule's copy.
     */
    configure(paths: { xsltDir: string }): void {
      return call('configure', paths, nothing);
    },

    /**
     * Hands the core the app's preferences it reads itself (see CorePreferences).
     * Kept in the core's global `prefs`, so it lasts until the next call.
     */
    configurePreferences(preferences: CorePreferences): void {
      return call('configure', preferences, nothing);
    },

    /**
     * A new cylinder as the core makes one with the default cylinder set
     * (`create_new_cylinder()`): the type's size and working pressure, filled to it,
     * air. Null when no default cylinder is set.
     */
    defaultCylinder(): Cylinder | null {
      return call('defaultCylinder');
    },

    // --- Reads -----------------------------------------------------------------

    listDives(): DiveSummary[] {
      return call('listDives');
    },

    /** Links photos and videos to several dives, all or none. */
    linkDiveMedia(groups: { id: number; add: DivePicture[] }[]): number {
      return write('linkDiveMedia', { groups });
    },

    localPhotoLinks(): string[] {
      return call('localPhotoLinks');
    },

    promotePhotoLinks(links: Record<string, string>): number {
      return write('promotePhotoLinks', { links });
    },

    getDive(id: number): Dive {
      return call('getDive', { id });
    },

    /**
     * Builds the plotted profile of one divecomputer (index 0 by default).
     *
     * `gf` sets the gradient factors the deco ceiling is computed with; omitted, the
     * core's 30/75 apply. They ride on the call because the core keeps them in a
     * global that the last caller wins - see cpp/API.md.
     */
    getProfile(id: number, dcIndex = 0, gf?: GradientFactors): PlotInfo {
      return call('getProfile', { id, dcIndex, ...gf });
    },

    /**
     * Aggregate statistics over the dives the filter matches. The aggregation runs
     * in C++ (the core's statistics.cpp, plus `timeline` / `byDuration` /
     * `siteCount` from the bindings), so a narrowed filter is recomputed there
     * rather than by filtering rows in JS - which is what keeps the numbers
     * identical to desktop Subsurface's.
     */
    getStatistics(filter?: StatsFilter): StatsSummary {
      return call('getStatistics', filter ? { filter } : {});
    },

    /**
     * One chart of the configurable statistics, and what its choices allow. The variables,
     * binners, operations and valid combinations are the desktop's own, compiled from
     * stats/statsvariables.cpp and stats/statsstate.cpp; see cpp/API.md.
     */
    statsChart(request: StatsChartRequest = {}): StatsChartResult {
      return call('statsChart', request);
    },

    /**
     * Nitrox calculator: MOD, best mix, pO2 and the no-decompression limit of a
     * square dive on the mix and on air. Pure core math (gas_mod, best_o2 and the
     * Buehlmann model in deco.cpp); it reads nothing from the logbook.
     */
    nitroxPlan(input: NitroxPlanInput): NitroxPlan {
      return call('nitroxPlan', input);
    },

    /**
     * Surface gradient factor over the surface interval after a dive (the latest
     * by default), with residual loading from the dives before it, stepped forward
     * on air at `ambientMbar`. Reads the logbook, changes nothing.
     */
    surfaceGf(input: SurfaceGfInput): SurfaceGfSeries {
      return call('surfaceGf', input);
    },

    /**
     * Runs the core's plan() and returns the result, notes included. Touches nothing
     * in the logbook, though the dives before `when` are part of the calculation.
     */
    planDive(input: PlanInput): PlanResult {
      return call('planDive', input);
    },

    /** Plans again and adds the result to the logbook as a planned dive. */
    savePlan(input: PlanInput): SavePlanResult {
      return write('savePlan', input);
    },

    /** MOD and END or EAD per pO2 for one mix, and optionally the best mix for a depth. */
    gasInfo(input: GasInfoInput): GasInfo {
      return call('gasInfo', input);
    },

    /** The core's table of cylinder types. */
    plannerOptions(): PlannerOptions {
      return call('plannerOptions');
    },

    /** Altitude to surface pressure or back, whichever is given. */
    plannerSurface(
      input: { altitudeMm: number } | { surfacePressureMbar: number },
    ): PlannerSurface {
      return call('plannerSurface', input);
    },

    listDiveSites(): DiveSite[] {
      return call('listDiveSites');
    },

    /** Messages the C++ core reported during the previous call, joined with "; ". */
    getLastError(): string {
      return call('getLastError');
    },

    // --- Writes ----------------------------------------------------------------

    /** Creates a site (no uuid) or updates the named one. Returns the uuid. */
    upsertDiveSite(site: DiveSiteInput): number {
      return write('upsertDiveSite', site, (reply) => reply.uuid);
    },

    /** Removes a site and detaches every dive that referenced it. */
    deleteDiveSite(uuid: number): void {
      return write('deleteDiveSite', { uuid }, nothing);
    },

    /**
     * Applies a partial update; absent fields are left alone. `historyKind` files the
     * change under something other than an edit, for one the diver did not make as such.
     */
    updateDive(id: number, patch: DivePatch, historyKind?: string): Dive {
      return write('updateDive', { id, patch, ...(historyKind ? { historyKind } : {}) });
    },

    /**
     * Adds a dive by hand, on a dive computer called "manually added dive", with a
     * profile the core draws from the figures. Numbered as the core numbers a new dive.
     */
    addDive(input: NewDiveInput): Dive {
      return write('addDive', input);
    },

    /** The dive `addDive(input)` would add, without adding it. */
    previewNewDive(input: NewDiveInput): Dive {
      return call('previewNewDive', input);
    },

    /** Takes the log back to before the newest change. Throws if there is none. */
    undo(): HistoryStepResult {
      return write('undo');
    },

    /** Puts back the change last undone. Throws if there is none. */
    redo(): HistoryStepResult {
      return write('redo');
    },

    getHistoryState(): HistoryState {
      return call('historyState');
    },

    /**
     * Writes the log out for the history now, which the first change after a load would do
     * otherwise. For a quiet moment: it takes as long as a third of the load.
     */
    primeHistory(): void {
      return write('primeHistory', {}, nothing);
    },

    /** Forgets the history, for changes that came from elsewhere (a git sync's merge). */
    clearHistory(): void {
      return write('clearHistory', {}, nothing);
    },

    /**
     * Removes a dive, detaching it from its dive site and its trip on the way out.
     * A trip this was the last dive of goes with it. See api.cpp, delete_dive().
     */
    deleteDive(id: number): DeleteDiveResult {
      return write('deleteDive', { id });
    },

    /**
     * The dive as `updateDive(id, patch)` would leave it, without applying it.
     *
     * This is a read: the log is untouched and `siteUuid` is ignored. It exists so
     * the editor can show the SAC rate that follows from the cylinder sizes and
     * pressures being typed, computed by the core rather than by a second
     * implementation of gas compressibility in TypeScript. See dive-edit.cpp,
     * preview_dive().
     */
    previewDive(id: number, patch: DivePatch): Dive {
      return call('previewDive', { id, patch });
    },

    /**
     * Takes every dive out of its trip and drops the trips. For logbooks a build
     * that still autogrouped has written trips into - the app cannot recognise
     * those on its own, so this is the user's undo. See trips.cpp, ungroup_dives().
     */
    ungroupDives(): UngroupResult {
      return write('ungroupDives');
    },

    // --- Downloading from a dive computer ---------------------------------------
    //
    // The download runs on a native thread into a log of its own. Nothing touches
    // the logbook until dcDownloadAccept merges the selected dives.

    /** Every dive computer the app can reach, by vendor. */
    dcListComputers(): DiveComputerVendor[] {
      return call('dcListComputers');
    },

    /** Which dive computer a Bluetooth name belongs to, or null. */
    dcDetect(name: string): DiveComputerIdentity | null {
      return call('dcDetect', { name });
    },

    /** Where the downloader keeps its fingerprint cache and its log. */
    configureDownloads(dataDir: string): void {
      return call('configure', { dataDir }, nothing);
    },

    dcDownloadStart(options: DownloadOptions): void {
      return call('dcDownloadStart', options, nothing);
    },

    /** The whole state of the session; onCoreEvent says when it is worth asking. */
    dcDownloadStatus(): DownloadStatus {
      return call('dcDownloadStatus');
    },

    dcDownloadCancel(): void {
      return call('dcDownloadCancel', {}, nothing);
    },

    /**
     * Merges the selected dives into the logbook and ends the session. As an import,
     * this is not on disk until the caller persists it.
     */
    dcDownloadAccept(indices: number[]): ImportResult {
      return write('dcDownloadAccept', { indices });
    },

    dcDownloadDiscard(): void {
      return call('dcDownloadDiscard', {}, nothing);
    },

    /** `knownAddresses`: dive computers that may have stopped advertising once bonded. */
    bleScanStart(knownAddresses: string[] = []): void {
      return call('bleScanStart', { knownAddresses }, nothing);
    },

    bleScanStop(): void {
      return call('bleScanStop', {}, nothing);
    },

    bleScanStatus(): BleScanStatus {
      return call('bleScanStatus');
    },

    /** Every trip that has dives, oldest first. */
    listTrips(): Trip[] {
      return call('listTrips');
    },

    /**
     * A new trip holding these dives, which leave any trip they were in. Named after
     * the site of the oldest dive unless `location` is given.
     */
    createTrip(diveIds: number[], location?: string): Trip {
      return write('createTrip', location === undefined ? { diveIds } : { diveIds, location });
    },

    /** Moves dives into a trip. A trip left without dives goes away. */
    addDivesToTrip(diveIds: number[], tripId: number): Trip {
      return write('addDivesToTrip', { diveIds, tripId });
    },

    /**
     * Takes dives out of their trips and marks them not to be grouped again. A trip
     * left without dives goes away, its location and notes with it.
     */
    removeDivesFromTrip(diveIds: number[]): RemoveFromTripResult {
      return write('removeDivesFromTrip', { diveIds });
    },

    /** Applies a partial update to a trip's location and notes. */
    updateTrip(id: number, patch: TripPatch): Trip {
      return write('updateTrip', { id, ...patch });
    },

    /** The neighbouring dives that can be merged, oldest first. */
    listMergePairs(): MergePair[] {
      return call('listMergePairs');
    },

    /** What mergeDives() would leave behind. A read: nothing changes. */
    previewMerge(diveIds: number[]): MergePreview {
      return call('previewMerge', { diveIds });
    },

    /**
     * Replaces neighbouring dives with one merged dive, which has a new id. Numbers
     * of later dives can change, and a trip left without dives goes away. There is no
     * undo. See merge.cpp, merge_dives().
     */
    mergeDives(diveIds: number[]): MergeResult {
      return write('mergeDives', { diveIds });
    },

    /**
     * Moves dive computer `dcIndex` to the front of the dive, desktop's "Make first dive
     * computer". The dive keeps its id; what reads the first computer (the summary's mode,
     * SSI upload, CSV export) reads this one afterwards. Index 0 changes nothing; an index
     * out of range throws. Undoable. See merge.cpp, make_first_dive_computer().
     */
    makeFirstDiveComputer(id: number, dcIndex: number): Dive {
      return write('makeFirstDiveComputer', { id, dcIndex });
    },

    /**
     * Patches several dives as `updateDive` does, all or none, as one undo step. Costs what
     * one edit costs, since the log is written out once. Resolves the dives in input order.
     */
    updateDives(rows: readonly { id: number; patch: DivePatch }[]): Dive[] {
      return write('updateDives', { rows });
    },

    /**
     * A hash per dive of what its plotted depth, temperature and heart rate come from: the
     * same hash, the same series. One cheap call, where `getProfile` is the dear one.
     */
    listSampleHashes(): { id: number; hash: string }[] {
      return call('listSampleHashes');
    },

    bulkEdit(rows: readonly BulkRow[]): number {
      return write('bulkEdit', { rows });
    },
  };
}

export type Core = ReturnType<typeof createCore>;

/** The same functions over a carrier that answers later. */
export type AsyncCore = {
  [K in keyof Core]: (...args: Parameters<Core[K]>) => Promise<ReturnType<Core[K]>>;
};
