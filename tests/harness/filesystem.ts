// AI-generated (Claude)
import {
  openSync,
  closeSync,
  readSync,
  writeSync,
  statSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  copyFileSync,
  readdirSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, join } from 'node:path';

/** Every file of the logbook in `directory`, by the paths its manifest lists. */
export function readBook(directory: string): Record<string, Uint8Array> {
  const bytes = (path: string) => new Uint8Array(readFileSync(join(directory, path)));
  const { files, attachments } = JSON.parse(Buffer.from(bytes('manifest.json')).toString());
  const paths = ['manifest.json', ...Object.values<string>(files), ...attachments];
  return Object.fromEntries(paths.map((path) => [path, bytes(path)]));
}

export function filesystem(root: { path: string }) {
  class Entry {
    uri: string;
    constructor(base: string | Entry, ...parts: string[]) {
      this.uri = join(typeof base === 'string' ? base.replace('file://', '') : base.uri, ...parts);
    }
    get name() {
      return basename(this.uri);
    }
    get size() {
      return statSync(this.uri).size;
    }
    list(): Entry[] {
      return readdirSync(this.uri).map((name) => new Entry(this, name));
    }
    open() {
      const fd = openSync(this.uri, 'r+');
      return {
        offset: 0,
        readBytesSync(n: number) {
          const b = new Uint8Array(n);
          const count = readSync(fd, b, 0, n, this.offset);
          this.offset += count;
          return b.subarray(0, count);
        },
        writeBytesSync(b: Uint8Array) {
          this.offset += writeSync(fd, b, 0, b.length, this.offset);
        },
        close: () => closeSync(fd),
      };
    }
    get exists() {
      return existsSync(this.uri);
    }
    get parentDirectory(): Entry {
      return new Entry(dirname(this.uri));
    }
    create() {
      mkdirSync(this.uri, { recursive: true });
    }
    delete() {
      rmSync(this.uri, { recursive: true });
    }
    moveSync(dest: Entry) {
      renameSync(this.uri, dest.uri);
      this.uri = dest.uri;
    }
    copySync(dest: Entry) {
      copyFileSync(this.uri, dest.uri);
    }
    writeSync(data: Uint8Array | string) {
      writeFileSync(this.uri, data);
    }
    textSync() {
      return readFileSync(this.uri, 'utf8');
    }
    async digest() {
      return createHash('sha256').update(readFileSync(this.uri)).digest('hex');
    }
    bytesSync() {
      return new Uint8Array(readFileSync(this.uri));
    }
  }
  return {
    FileMode: { ReadOnly: 'r' },
    Directory: Entry,
    File: class extends Entry {
      create() {
        mkdirSync(dirname(this.uri), { recursive: true });
        writeFileSync(this.uri, '');
      }
    },
    Paths: {
      get cache() {
        return root.path;
      },
      get document() {
        return root.path;
      },
    },
  };
}
