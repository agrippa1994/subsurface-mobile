// AI-generated (Claude)
// Where a dive is shown: the same screen is pushed in three stacks.

/**
 * The stacks this screen is pushed in. Its own links (Edit, Sync to SSI) stay in
 * the same stack, so Back from them returns here rather than to another tab.
 */
export type DiveStackPath = '/dives' | '/sites/dive' | '/statistics/dive';

/** Where each stack shows a dive site, so Back from it returns to the dive. */
export const SITE_PATH: Record<DiveStackPath, string> = {
  '/dives': '/dives/site',
  '/sites/dive': '/sites',
  '/statistics/dive': '/statistics/site',
};
