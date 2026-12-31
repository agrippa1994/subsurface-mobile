// AI-generated (Claude)
// What a sync does, decided from where the two branches stand.
//
// The sync commits the working logbook first (src/lib/git/sync.ts), so the
// decision is between the local branch - which then holds every change made
// on this device - and the server's branch as just fetched:
//
//   - nothing anywhere                -> start the history
//   - the server has nothing          -> push ours
//   - same commit                     -> nothing to do
//   - ours is ahead                   -> push
//   - ours is behind                  -> take the server's logbook as is
//   - both moved on (or no shared     -> merge the server's logbook into ours,
//     history at all)                    commit with both parents, push
//   - a first sync                    -> take the server's logbook on a device with
//                                        nothing on it yet, else merge: it never
//                                        goes in the place of what is there
//
// A logbook is XML that a line-based git merge would wreck, so "merge" is the
// core's own: the server's file is imported into the loaded log, the way an
// imported file is merged (matching dives are combined, new ones added). The
// cost is that a dive deleted on one side and kept on the other comes back.

export type Standing = {
  /** This device's branch. Null before its first sync. */
  local: string | null;
  server: string | null;
  /** How the two compare, if both are there and differ. */
  relation: { ahead: number; behind: number } | null;
  /** Nothing is on this device yet. */
  empty: boolean;
  /** The device holds, unchanged, a commit from before a book was more than its dives. */
  legacy: boolean;
};

export type SyncPlan =
  | { kind: 'start' }
  | { kind: 'push'; head: string }
  | { kind: 'up-to-date'; head: string }
  /** `adopt`: the server's book has an identity this device's does not have yet. */
  | { kind: 'take'; server: string; adopt: boolean }
  | { kind: 'merge'; local: string | null; server: string };

export function planSync({ local, server, relation, empty, legacy }: Standing): SyncPlan {
  if (server === null) {
    return local === null ? { kind: 'start' } : { kind: 'push', head: local };
  }
  if (local === null) {
    return empty ? { kind: 'take', server, adopt: false } : { kind: 'merge', local, server };
  }
  if (local === server) {
    return { kind: 'up-to-date', head: local };
  }
  if (relation === null) {
    throw new Error('Two different commits need comparing before a sync can go on.');
  }
  if (relation.behind === 0) {
    return { kind: 'push', head: local };
  }
  if (relation.ahead === 0) {
    return { kind: 'take', server, adopt: legacy };
  }
  return { kind: 'merge', local, server };
}

/** Short commit id, the length git itself prints. */
export function shortId(commit: string): string {
  return commit.slice(0, 7);
}

export type SyncMode =
  | 'sync'
  | 'pull'
  /** The server's logbook takes the place of this one, whatever changed here. */
  | 'force-pull';

export type SyncOutcome =
  /** Nothing new on either side. */
  | 'up-to-date'
  /** Only this device had changes; they were pushed (or, pulling, committed). */
  | 'sent'
  /** Only the server had changes; the logbook now is the server's. */
  | 'received'
  /** The logbook now is the server's, because that was asked for. */
  | 'replaced'
  /** Both had changes; the server's were merged in. */
  | 'merged';

export type SyncResult = {
  outcome: SyncOutcome;
  pushed: boolean;
  /** Commits on this device the server does not have yet (pull only). */
  unpushed: boolean;
  head: string;
};
