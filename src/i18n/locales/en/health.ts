// AI-generated (Claude)
export default {
  section: 'Apple Health',
  toggle: 'Sync dives to Apple Health',
  status: {
    label: 'Status',
    off: 'Off',
    noAccess: 'No access: allow it in the Health app',
    syncing: 'Syncing...',
    syncingProgress: 'Syncing {{done}} of {{total}}...',
    error: 'Stopped: {{error}}',
    failed_one: '{{count}} dive could not be written',
    failed_other: '{{count}} dives could not be written',
    elsewhere_one: 'Up to date; {{count}} dive is already in Health from another app',
    elsewhere_other: 'Up to date; {{count}} dives are already in Health from another app',
    conflicts: 'Review possible duplicates or conflicting edits in Health ({{count}})',
    incomplete: 'Some data could not be shared. Check Health permissions ({{count}})',
    upToDate: 'Up to date',
    waiting: 'Waiting for the logbook',
    removing: 'Removing...',
  },
  lastSync: 'Last sync',
  syncNow: 'Sync now',
  removeAll: 'Remove dives from Apple Health',
  footer:
    'Subsurface exports dives with permitted samples, location and log details. It checks readable diving workouts for likely duplicates. Uncertain matches and conflicting edits are left unchanged. Review them in Health.',
  noAccessTitle: 'No access to Apple Health',
  noAccessMessage:
    'Subsurface may not write workouts. Allow it in the Health app under your profile, Apps, Subsurface.',
  openHealth: 'Open Health',
  failed: 'Apple Health',
  removeTitle: 'Remove dives from Apple Health?',
  removeMessage:
    'Every workout Subsurface wrote is removed from Apple Health, with its samples, and syncing is switched off. Your logbook is not changed.',
  remove: 'Remove',
  removedTitle: 'Removed',
  removedMessage_one: '{{count}} dive was removed from Apple Health.',
  removedMessage_other: '{{count}} dives were removed from Apple Health.',
};
