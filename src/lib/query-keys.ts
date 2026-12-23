// AI-generated (Claude)
// Query keys.
//
// Everything read out of the loaded logbook lives under ['log', 'data'], and
// the load itself under ['log'] alone. That split matters:
//
//   - a mutation invalidates ['log', 'data'], which re-reads the dives, sites,
//     profiles and statistics but must NOT re-run loadFromXML;
//   - a load, import or replace resets ['log', 'data'] wholesale, because dive
//     ids are process-local and are reassigned on every loadFromXML. A key such as
//     ['log','data','dive',7] cached across a load points at a different dive
//     (see modules/ssrf-core/cpp/API.md).
//
// Dive site uuids are persisted and stable, but they live under the same root
// for the simple reason that a reload replaces those objects too.

import type { GradientFactors, StatsFilter, Units } from '@/models';

export const queryKeys = {
  /** The loaded logbook itself: { path, lastLoad }. */
  log: () => ['log'] as const,
  /** Root of everything read out of the loaded logbook. */
  logData: () => ['log', 'data'] as const,

  dives: () => ['log', 'data', 'dives'] as const,
  /** The equipment, configurations and packing lists kept beside the log. */
  equipment: () => ['log', 'data', 'equipment'] as const,
  sites: () => ['log', 'data', 'sites'] as const,
  trips: () => ['log', 'data', 'trips'] as const,
  mergePairs: () => ['log', 'data', 'merge-pairs'] as const,
  /** The dive in a file another diver shared, held against the log: its number, its site. */
  sharedDive: (file: string) => ['log', 'data', 'shared-dive', file] as const,
  dive: (id: number) => ['log', 'data', 'dive', id] as const,
  /**
   * One plotted profile. The gradient factors are part of the key because they
   * change what the core computes: without them a cached plot would keep the
   * ceiling of the previous setting.
   */
  profile: (id: number, dcIndex: number, gf: GradientFactors) =>
    ['log', 'data', 'profile', id, dcIndex, gf.gfLow, gf.gfHigh] as const,
  /** Every profile of one dive, whichever dive computer it came from. */
  diveProfiles: (id: number) => ['log', 'data', 'profile', id] as const,
  /**
   * The surface GF series after a dive (null: the latest). The ambient pressure
   * and gradient factors are in the key because the core computes with them.
   */
  surfaceGf: (id: number | null, gf: GradientFactors, ambientMbar: number) =>
    ['log', 'data', 'surface-gf', id, gf.gfLow, gf.gfHigh, ambientMbar] as const,
  statistics: (filter?: StatsFilter) => ['log', 'data', 'statistics', filter ?? null] as const,
  /** Every chart: their labels hold month names, which follow the device's region. */
  statsCharts: () => ['log', 'data', 'stats-chart'] as const,
  /** One chart of the configurable statistics; the units pick its binners. */
  statsChart: (config: unknown, filter: StatsFilter | undefined, units: Units) =>
    ['log', 'data', 'stats-chart', config, filter ?? null, units] as const,

  /** Preferences: a file of its own, untouched by loading a logbook. */
  settings: () => ['settings'] as const,

  /**
   * Everything about the SSI account and its catalogue. A root of its own for
   * the same reason as settings: none of it comes out of the logbook, so a
   * reload must not drop the signed-in account or the downloaded site index.
   * These are also the app's only keys backed by the network rather than by a
   * synchronous native call, so the queries under them set their own staleTime
   * (see src/queries/ssi.ts).
   */
  ssi: () => ['ssi'] as const,
  ssiAccount: () => ['ssi', 'account'] as const,
  ssiSiteIndex: () => ['ssi', 'site-index'] as const,
  ssiSiteIndexInfo: () => ['ssi', 'site-index', 'info'] as const,
  /** Reference data: what the codes in a site's details stand for. */
  ssiSiteLookups: () => ['ssi', 'site-lookups'] as const,
  ssiSiteDetail: (id: number) => ['ssi', 'site-detail', id] as const,
  /** Root of what belongs to the signed-in diver, and goes with the account. */
  ssiPersonal: () => ['ssi', 'personal'] as const,
  /**
   * What a sync needs out of the SSI logbook: the next free dive number and the
   * diver's buddy list. One key because it is one `get_divelog` call.
   */
  ssiLogbook: () => ['ssi', 'personal', 'logbook'] as const,
  /** The full SSI logbook, for the import screen. Large, so held only briefly. */
  ssiDownload: () => ['ssi', 'personal', 'download'] as const,
  /** The diver's certification cards and the name on them. */
  ssiCards: () => ['ssi', 'personal', 'cards'] as const,
  /** The Wallet signing certificate, as a summary; the key itself is never cached. */
  walletIdentity: () => ['wallet', 'identity'] as const,

  /**
   * The git sync: its settings file, the key in the keychain (as a summary -
   * the private key itself is never cached), and where the branches stand. A
   * root of its own for the same reason as SSI: none of it comes out of the
   * logbook.
   */
  git: () => ['git'] as const,
  gitConfig: () => ['git', 'config'] as const,
  gitKey: () => ['git', 'key'] as const,
  /** Every branch's status. */
  gitStatus: () => ['git', 'status'] as const,
  gitBranchStatus: (branch: string) => ['git', 'status', branch] as const,
};
