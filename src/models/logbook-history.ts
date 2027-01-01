// AI-generated (Claude)
// What the undo history says, in a diver's words.
//
// The core reports the facts of a change (modules/ssrf-core/src/core/api/history.ts); the wording is
// here, so that it is plain data to test: one table, with every kind of change there is.

import { computerModel } from './dive-computers';
import type { HistoryEntry, HistoryKind, HistoryState } from './index';
import { t } from '@/i18n';

export type HistoryDirection = 'undo' | 'redo';

function capitalized(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

/** "Dive 42", or the site for a dive with no number. */
function diveName(entry: HistoryEntry): string {
  if (entry.diveNumber) {
    return t('history.dive.number', { number: entry.diveNumber });
  }
  return entry.diveSite ? t('history.dive.atSite', { site: entry.diveSite }) : t('history.dive.plain');
}

function mergedName(entry: HistoryEntry): string {
  const numbers = entry.diveNumbers ?? [];
  return numbers.length >= 2
    ? t('history.dives.merged', { list: numbers.slice(0, -1).join(', '), last: numbers[numbers.length - 1] })
    : t('history.dives.plain');
}

/**
 * What was changed, in a menu title ("Dive Site Blue Hole"), inside a sentence ("dive site
 * Blue Hole") and at the start of one.
 */
type Name = { title: string; inline: string; first: string };

function nameOf(title: string, inline: string): Name {
  return { title, inline, first: capitalized(inline) };
}

function named(what: 'site' | 'trip', given: string | undefined): Name {
  const name = given?.trim() ?? '';
  return name === ''
    ? nameOf(t(`history.${what}.titlePlain`), t(`history.${what}.inlinePlain`))
    : nameOf(t(`history.${what}.title`, { name }), t(`history.${what}.inline`, { name }));
}

const site = (entry: HistoryEntry) => named('site', entry.siteName);
const trip = (entry: HistoryEntry) => named('trip', entry.tripLocation);

/** "Dive" for one, "3 Dives" for more. */
function dives({ diveCount: count = 0 }: HistoryEntry): Name {
  return nameOf(t('history.count.title', { count }), t('history.count.inline', { count }));
}

function added(entry: HistoryEntry): number {
  return Math.max(0, entry.divesAfter - entry.divesBefore);
}

type Words = {
  /** Names the change, for a menu: "Delete Dive 42" reads after "Undo". */
  title: (entry: HistoryEntry) => string;
  /** Says it happened, for the toast: "Dive 42 deleted". */
  done: (entry: HistoryEntry) => string;
  /**
   * No toast for a change the diver did not make as such, with its own confirmation on
   * screen. It is still in the history, as what it is.
   */
  quiet?: true;
};

const IMPORTED: Words = {
  title: (entry) =>
    added(entry) > 0 ? t('history.title.importCount', { count: added(entry) }) : t('history.title.import'),
  done: (entry) =>
    added(entry) > 0 ? t('history.done.imported', { count: added(entry) }) : t('history.done.importedNone'),
};

const WORDS: Record<HistoryKind, Words> = {
  addDive: {
    title: () => t('history.title.addDive'),
    done: () => t('history.done.addDive'),
  },
  updateDive: {
    title: (entry) => t('history.title.updateDive', { dive: diveName(entry) }),
    done: (entry) => t('history.done.updateDive', { dive: diveName(entry) }),
  },
  bulkEdit: {
    title: (entry) => t('history.title.updateDive', { dive: dives(entry).title }),
    done: (entry) => t('history.done.updateDive', { dive: dives(entry).first }),
  },
  deleteDive: {
    title: (entry) => t('history.title.deleteDive', { dive: diveName(entry) }),
    done: (entry) => t('history.done.deleteDive', { dive: diveName(entry) }),
  },
  mergeDives: {
    title: (entry) => t('history.title.mergeDives', { dives: mergedName(entry) }),
    done: (entry) => t('history.done.mergeDives', { dives: mergedName(entry) }),
  },
  makeFirstDiveComputer: {
    title: (entry) => t('history.title.makeFirstComputer', { dive: diveName(entry) }),
    done: (entry) => {
      const model = computerModel(entry.computerModel?.trim() ?? '');
      const dive = diveName(entry);
      return model === ''
        ? t('history.done.makeFirstComputer', { dive })
        : t('history.done.makeFirstComputerModel', { model, dive });
    },
  },
  linkDiveMedia: {
    title: () => t('history.title.linkDiveMedia'),
    done: () => t('history.done.linkDiveMedia'),
  },
  promotePhotoLinks: {
    title: () => t('history.title.promotePhotoLinks'),
    done: () => t('history.done.promotePhotoLinks'),
  },
  ssiSyncTag: {
    title: (entry) => t('history.title.ssiTag', { dive: diveName(entry) }),
    done: (entry) => t('history.done.ssiTag', { dive: diveName(entry) }),
    quiet: true,
  },
  upsertDiveSite: {
    title: (entry) =>
      entry.isNew
        ? t('history.title.addSite', { site: site(entry).title })
        : t('history.title.editSite', { site: site(entry).title }),
    done: (entry) =>
      entry.isNew
        ? t('history.done.siteAdded', { site: site(entry).first })
        : t('history.done.siteUpdated', { site: site(entry).first }),
  },
  deleteDiveSite: {
    title: (entry) => t('history.title.deleteSite', { site: site(entry).title }),
    done: (entry) =>
      entry.siteDives
        ? t('history.done.siteDeletedDives', { site: site(entry).first, count: entry.siteDives })
        : t('history.done.siteDeleted', { site: site(entry).first }),
  },
  createTrip: {
    title: (entry) => t('history.title.createTrip', { trip: trip(entry).title }),
    done: (entry) => t('history.done.tripCreated', { trip: trip(entry).first }),
  },
  addDivesToTrip: {
    title: (entry) =>
      t('history.title.addToTrip', { dives: dives(entry).title, trip: trip(entry).title }),
    done: (entry) =>
      t('history.done.movedToTrip', { dives: dives(entry).first, trip: trip(entry).inline }),
  },
  removeDivesFromTrip: {
    title: (entry) => t('history.title.removeFromTrip', { dives: dives(entry).title }),
    done: (entry) => t('history.done.removedFromTrip', { dives: dives(entry).first }),
  },
  updateTrip: {
    title: (entry) => t('history.title.updateTrip', { trip: trip(entry).title }),
    done: (entry) => t('history.done.tripUpdated', { trip: trip(entry).first }),
  },
  ungroupDives: {
    title: () => t('history.title.ungroup'),
    done: () => t('history.done.ungrouped'),
  },
  importFile: IMPORTED,
  addSharedDive: IMPORTED,
  dcDownloadAccept: {
    title: (entry) =>
      added(entry) > 0
        ? t('history.title.downloadCount', { count: added(entry) })
        : t('history.title.download'),
    done: (entry) =>
      added(entry) > 0
        ? t('history.done.downloaded', { count: added(entry) })
        : t('history.done.downloadedNone'),
  },
  savePlan: {
    title: () => t('history.title.savePlan'),
    done: () => t('history.done.savePlan'),
  },
};

export function changeTitle(entry: HistoryEntry): string {
  return WORDS[entry.kind].title(entry);
}

export function changeDone(entry: HistoryEntry): string {
  return WORDS[entry.kind].done(entry);
}

export function undoTitle(entry: HistoryEntry): string {
  return t('history.undoTitle', { title: changeTitle(entry) });
}

export function redoTitle(entry: HistoryEntry): string {
  return t('history.redoTitle', { title: changeTitle(entry) });
}

export type HistoryToast = {
  /** A new one replaces the last, and starts its time over. */
  key: number;
  message: string;
  action: HistoryDirection;
  actionLabel: string;
  /** The action in full, for VoiceOver, where "Undo" alone says too little. */
  actionAccessibilityLabel: string;
  /** Spoken as it appears, since a screen reader user may be elsewhere on screen. */
  announcement: string;
};

/** What to show now that the history is `state`, or null for nothing. */
export function historyToast(state: HistoryState): HistoryToast | null {
  switch (state.lastAction) {
    case 'change':
    case 'redo': {
      const entry = state.undo;
      if (!entry || WORDS[entry.kind].quiet) {
        return null;
      }
      const message = changeDone(entry);
      return {
        key: state.revision,
        message,
        action: 'undo',
        actionLabel: t('history.undo'),
        actionAccessibilityLabel: undoTitle(entry),
        announcement: t('history.undoAvailable', { message }),
      };
    }
    case 'undo': {
      const entry = state.redo;
      if (!entry) {
        return null;
      }
      const message = t('history.undid', { title: changeTitle(entry) });
      return {
        key: state.revision,
        message,
        action: 'redo',
        actionLabel: t('history.redo'),
        actionAccessibilityLabel: redoTitle(entry),
        announcement: t('history.redoAvailable', { message }),
      };
    }
    default:
      return null;
  }
}
