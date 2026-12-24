// AI-generated (Codex)
import { Directory, File, FileMode } from 'expo-file-system';
import { zipSync } from 'fflate';
import { crcUpdate, zipIndex, type RangeReader } from '@/models/book-zip';
import { BOOK, limit, manifest, type Snapshot, validate } from '@/models/book-format';
import { discard } from './files';

function requireValid(value: unknown): asserts value {
  if (!value) throw new Error('Invalid or oversized logbook ZIP');
}

async function copy(size: number, read: RangeReader, write: (data: Uint8Array) => void) {
  let crc = -1;
  for (let offset = 0; offset < size;) {
    const n = Math.min(512 * 1024, size - offset);
    const chunk = read(offset, n);
    requireValid(chunk.length === n);
    crc = crcUpdate(crc, chunk);
    write(chunk);
    offset += n;
    if (offset < size) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return ~crc >>> 0;
}

/**
 * Checks a logbook laid out in `dir` and returns its paths, the manifest first. Only JSON
 * is read into JS; whether the SSRF parses is for the native module to say.
 */
export function checkBook(dir: Directory) {
  const files: Snapshot = {};
  const m = new File(dir, BOOK.manifest);
  requireValid(m.size <= 65536);
  const paths = manifest(m.bytesSync()).paths;
  let total = 0;
  for (const path of paths) {
    const f = new File(dir, path);
    requireValid(f.exists && (total += f.size) <= limit);
    if (path.startsWith('attachments/') || path === BOOK.dives) {
      files[path] = new Uint8Array(f.size ? 1 : 0);
    } else {
      requireValid(f.size <= 8 * 1024 * 1024);
      files[path] = f.bytesSync();
    }
  }
  validate(files);
  return paths;
}

export async function writeZip(dir: Directory, dest: File) {
  const paths = checkBook(dir);
  // Let fflate encode the headers for empty STORE entries. Patch each size,
  // CRC and offset as the real file contents are streamed between headers.
  const template = zipSync(Object.fromEntries(paths.map((p) => [p, new Uint8Array(0)])), {
    level: 0,
  });
  const view = new DataView(template.buffer, template.byteOffset, template.length);
  const end = template.length - 22;
  const central = view.getUint32(end + 16, true);
  const put = (i: number, n: number) => view.setUint32(i, n, true);
  let l = 0,
    c = central,
    pos = 0;
  dest.create({ overwrite: true });
  const out = dest.open(FileMode.ReadWrite);
  try {
    for (const path of paths) {
      const f = new File(dir, path);
      const size = f.size;
      const header = 30 + path.length;
      const input = f.open(FileMode.ReadOnly);
      try {
        out.offset = pos;
        out.writeBytesSync(template.slice(l, l + header));
        const crc = await copy(
          size,
          (_, n) => input.readBytesSync(n),
          (chunk) => out.writeBytesSync(chunk),
        );
        for (const i of [l + 14, c + 16]) {
          put(i, crc);
          put(i + 4, size);
          put(i + 8, size);
        }
        put(c + 42, pos);
        out.offset = pos;
        out.writeBytesSync(template.slice(l, l + header));
      } finally {
        input.close();
      }
      pos += header + size;
      l += header;
      c += 46 + path.length;
    }
    put(end + 16, pos);
    out.offset = pos;
    out.writeBytesSync(template.slice(central));
  } finally {
    out.close();
  }
}

export async function extractZip(source: File, dir: Directory) {
  const input = source.open(FileMode.ReadOnly);
  try {
    const read: RangeReader = (i, n) => {
      input.offset = i;
      return input.readBytesSync(n);
    };
    const entries = zipIndex(source.size, read);
    const m = entries.get(BOOK.manifest);
    requireValid(m && m.size <= 65536);
    const paths = manifest(read(m.start, m.size)).paths;
    requireValid(paths.length === entries.size && paths.every((p) => entries.has(p)));
    discard(dir);
    dir.create();
    for (const path of paths) {
      const { start, size, crc } = entries.get(path)!;
      const target = new File(dir, path);
      target.create({ intermediates: true });
      const out = target.open(FileMode.WriteOnly);
      try {
        const actual = await copy(
          size,
          (i, n) => read(start + i, n),
          (chunk) => out.writeBytesSync(chunk),
        );
        requireValid(actual === crc);
      } finally {
        out.close();
      }
    }
    checkBook(dir);
  } finally {
    input.close();
  }
}
