// AI-generated (Claude)
// What the core asks of where it runs: files, and nothing else. The app gives it
// expo-file-system (../files.ts), the tests node:fs. Paths are plain, without file://.

export type CoreFiles = {
  /** Throws if there is no such file. */
  read(path: string): Uint8Array;
  /** Throws if its folder is not there, or nothing can be written in it. */
  write(path: string, contents: Uint8Array | string): void;
  /** With those it is in. Fine if it is there. */
  createFolder(path: string): void;
  /** Replaces `to`, in one step. */
  rename(from: string, to: string): void;
  copy(from: string, to: string): void;
  remove(path: string): void;
  exists(path: string): boolean;
};

let files: CoreFiles | undefined;

export function setCoreFiles(implementation: CoreFiles): void {
  files = implementation;
}

export function coreFiles(): CoreFiles {
  if (!files) throw new Error('the core has no file access yet (setCoreFiles)');
  return files;
}
