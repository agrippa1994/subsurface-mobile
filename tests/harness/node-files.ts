// AI-generated (Claude)
// The files of the core in the tests. In the app they are expo-file-system's.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';

import type { CoreFiles } from '../../modules/ssrf-core/src/core/host';

export const nodeFiles: CoreFiles = {
  read: (path) => new Uint8Array(readFileSync(path)),
  write: writeFileSync,
  createFolder: (path) => {
    mkdirSync(path, { recursive: true });
  },
  rename: renameSync,
  copy: copyFileSync,
  remove: rmSync,
  exists: existsSync,
};
