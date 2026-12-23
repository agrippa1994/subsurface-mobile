// AI-generated (Claude)
// Public TypeScript API of the git-sync native module: typed wrappers over the
// methods of cpp/git-sync-call.cpp. Which of them to call, and in what order, is
// src/lib/git/sync.ts.
import GitSyncModule from './GitSyncModule';

export type GitSyncErrorCode =
  'failed' | 'unknown-host-key' | 'host-key-mismatch' | 'auth-failed' | 'push-rejected';

type ErrorDetails = {
  code: GitSyncErrorCode;
  message: string;
  /** Set for the two host key codes: which server, and what key it presented. */
  host?: string;
  fingerprint?: string;
};

export class GitSyncError extends Error {
  readonly code: GitSyncErrorCode;
  readonly host?: string;
  readonly fingerprint?: string;

  constructor({ code, message, host, fingerprint }: ErrorDetails) {
    super(message);
    this.name = 'GitSyncError';
    this.code = code;
    this.host = host;
    this.fingerprint = fingerprint;
  }
}

type Envelope<T> = { ok: true; result: T } | { ok: false; error: ErrorDetails };

async function call<T>(method: string, args: object = {}): Promise<T> {
  const reply = JSON.parse(await GitSyncModule.call(method, JSON.stringify(args))) as Envelope<T>;
  if (!reply.ok) throw new GitSyncError(reply.error);
  return reply.result;
}

/** Everything a network operation needs. */
export type Remote = {
  /** `git@host:owner/repo.git` or `ssh://user@host[:port]/path`. */
  url: string;
  /** The private key, as the text of an OpenSSH or PEM key file. */
  privateKey: string;
  passphrase?: string;
  /** SHA256 fingerprint of the host key the user trusted, if any yet. */
  trustedHostKey?: string;
};

/** A fresh Ed25519 key: the 32-byte seed and public key, base64. */
export function generateKeyPair(): Promise<{ seed: string; publicKey: string; checkInt: number }> {
  return GitSyncModule.generateKeyPair();
}

/** Throws away the app's repository (history, remote refs). The logbook stays. */
export function resetRepository(): Promise<void> {
  return call('resetRepository');
}

export type Heads = { local: string | null; remote: string | null };

/**
 * The branch here and the server's branch as of the last fetch or push. Creates
 * the repository if it does not exist yet, which the functions below need.
 */
export function heads(branch: string): Promise<Heads> {
  return call('heads', { branch });
}

/** Fetches the branch. Resolves to the server's commit, or null without one. */
export function fetchBranch(branch: string, remote: Remote): Promise<string | null> {
  return call('fetch', { branch, remote });
}

/** Pushes the branch, fast-forward only. */
export function pushBranch(branch: string, remote: Remote): Promise<void> {
  return call('push', { branch, remote });
}

/** A file to commit, a plain path. Without a source, the file is removed. */
export type FileChange = { pathInRepo: string; source: string | null };

export type CommitFileArgs = {
  /** The file to commit, a plain path. */
  file: string;
  pathInRepo: string;
  /** What changes beside it. */
  additional?: FileChange[];
  branch: string;
  /** Zero (a first commit), one, or two (a merge) commit ids. */
  parents: string[];
  message: string;
  authorName: string;
  authorEmail: string;
  /** With one parent: commit nothing if the files are what the parent has. */
  skipIfUnchanged?: boolean;
};

/** Commits the file and moves the branch to the new commit. */
export function commitFile(args: CommitFileArgs): Promise<{ commit: string; created: boolean }> {
  return call('commitFile', args);
}

export function setBranch(branch: string, commit: string): Promise<void> {
  return call('setBranch', { branch, commit });
}

/** Writes a file as of a commit to `destination`. False if it is not in there. */
export function extractFile(
  commit: string,
  pathInRepo: string,
  destination: string,
): Promise<boolean> {
  return call('extractFile', { commit, pathInRepo, destination });
}

export function aheadBehind(
  local: string,
  upstream: string,
): Promise<{ ahead: number; behind: number }> {
  return call('aheadBehind', { local, upstream });
}

export type CommitInfo = { id: string; message: string; time: number };

export function describeCommit(commit: string): Promise<CommitInfo> {
  return call('describeCommit', { commit });
}
