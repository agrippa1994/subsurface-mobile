// AI-generated (Claude)
export default {
  unreadable: 'The logbook could not be read.',
  unknown: 'Unknown error',
  more: '(+{{number}} more)',
  noLogbook: 'No logbook is open, so the change could not be saved.',
  logbookChanged: 'The logbook changed during this operation.',
  syncRunning: 'A sync is running. Try again when it has finished.',
  ssi: {
    noLookups: 'SSI provided no lookup tables.',
    noSite: 'SSI could not provide this site. Refresh the catalogue in Settings.',
    http: 'SSI returned HTTP {{status}}.',
    refused: 'SSI refused the request.',
    noCatalogue: 'The dive site download contained no catalogue.',
    emptyCatalogue: 'The dive site catalogue came back empty.',
    noSiteList: 'SSI returned no dive site list.',
    shortList: 'The dive site list stopped short of the whole catalogue.',
    noToken: 'SSI accepted the sign-in but sent no session token.',
    signInFirst: 'Sign in to SSI in Settings first.',
    noDives: 'SSI returned no dives, so the logbook was left as it is.',
  },
  git: {
    noUrl: 'Set the repository URL first.',
    passphrase: 'This key is protected by a passphrase.',
    noRepository: 'Set up the repository first.',
    noKey: 'Generate or import an SSH key first.',
    noServerLogbook: 'There is no logbook on the server. Nothing was changed.',
  },
  invalidBackup: 'Invalid, oversized or unsupported backup.',
  bookConflict:
    'Logbook identity or equipment differs. Export a backup and reconcile the files before syncing.',
};
