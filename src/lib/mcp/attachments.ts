// AI-generated (Claude)
import { uuid } from 'expo';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { fromByteArray, toByteArray } from 'base64-js';
import { ToolArgumentError } from '@/models/mcp/args';
import type { AttachmentUpload, UploadResult } from '@/models/mcp/tool';
import { Image } from 'react-native';
import { imageBounds, withEquipmentImage } from '../equipment-image';
import { recordProblem } from '../diagnostics';
import { equipmentBook, saveEquipment } from '../equipment-book';
import { discard } from '../files';

const chunkSize = 512 * 1024;
const maxSize = 32 * 1024 * 1024;

function equipment(id: string) {
  const book = equipmentBook();
  const item = book.items.find((i) => i.id === id);
  if (!item) throw new ToolArgumentError('Unknown equipment ID');
  return { book, item };
}

function attached(id: string, path: string) {
  const result = equipment(id);
  if (!result.item.files?.includes(path))
    throw new ToolArgumentError('Attachment not on this item');
  return result;
}

export function readAttachment(id: string, path: string, offset: number, length: number) {
  // Only accept exact paths from the validated equipment manifest.
  attached(id, path);
  const file = new File(Paths.document, 'logbook', path);
  const size = file.size;
  if (!file.exists || !size || offset >= size)
    throw new ToolArgumentError('Missing file or invalid offset');
  const handle = file.open(FileMode.ReadOnly);
  try {
    handle.offset = offset;
    const bytes = handle.readBytesSync(Math.min(length, size - offset));
    if (!bytes.length) throw Error('Could not read attachment');
    const end = offset + bytes.length;
    return { path, size, offset, data: fromByteArray(bytes), nextOffset: end < size ? end : null };
  } finally {
    handle.close();
  }
}

export async function removeAttachment(id: string, path: string, check: () => void) {
  check();
  const { book, item } = attached(id, path);
  const files = item.files!.filter((p) => p !== path);
  const items = book.items.map((i) => (i === item ? { ...i, files } : i));
  await saveEquipment(book, { ...book, items }, {}, check);
  return { equipmentId: id, path, deleted: true };
}

function extension(bytes: Uint8Array, kind: AttachmentUpload['kind']) {
  const starts = (...signature: number[]) => signature.every((v, i) => bytes[i] === v);
  if (starts(255, 216, 255)) return 'jpg';
  if (starts(137, 80, 78, 71, 13, 10, 26, 10)) return 'png';
  if (kind === 'receipt' && starts(37, 80, 68, 70, 45)) return 'pdf';
  throw new ToolArgumentError('Expected JPEG or PNG, or PDF for receipts');
}

function checkTrailer(file: File, ext: string) {
  const handle = file.open(FileMode.ReadOnly);
  try {
    const length = Math.min(file.size, 1024);
    handle.offset = file.size - length;
    const tail = handle.readBytesSync(length);
    const ends = (...bytes: number[]) =>
      bytes.every((byte, i) => tail[tail.length - bytes.length + i] === byte);
    if (ext === 'jpg' && ends(255, 217)) return;
    if (ext === 'png' && ends(0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130)) return;
    if (ext === 'pdf') {
      // Structural sanity check only. Both xref tables and xref streams are legal.
      const match = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(String.fromCharCode(...tail));
      if (match && Number(match[1]) > 0 && Number(match[1]) < file.size) {
        handle.offset = Number(match[1]);
        const header = handle.readBytesSync(Math.min(64, file.size - handle.offset));
        if (/^(xref\s|\d+\s+\d+\s+obj\s)/.test(String.fromCharCode(...header))) return;
      }
    }
    throw new ToolArgumentError('Incomplete or invalid attachment');
  } finally {
    handle.close();
  }
}

async function validatedFile(file: File, ext: string) {
  checkTrailer(file, ext);
  if (ext === 'pdf') return file;
  const { width, height } = await Image.getSize(file.uri);
  return withEquipmentImage(file.uri, async (image) => {
    if (width <= imageBounds.maxWidth && height <= imageBounds.maxHeight) return file;
    const { SaveFormat } = await import('expo-image-manipulator');
    const format = ext === 'jpg' ? SaveFormat.JPEG : SaveFormat.PNG;
    const saved = await image.saveAsync({ format, compress: 0.88 });
    return new File(saved.uri);
  });
}

function removeCacheFile(file?: File) {
  try {
    if (file) discard(file);
  } catch (error) {
    recordProblem('mcp-server', error instanceof Error ? error : Error(String(error)));
  }
}

type Pending = { id: string; equipmentId: string; kind: AttachmentUpload['kind']; file: File };

function decodeChunk(data: string) {
  if (
    !data ||
    data.length > Math.ceil(chunkSize / 3) * 4 ||
    data.length % 4 ||
    /[^A-Za-z0-9+/=]/.test(data) ||
    data.slice(0, -2).includes('=')
  )
    throw new ToolArgumentError('Use standard padded Base64, at most 512 KiB decoded per chunk');
  const bytes = toByteArray(data);
  if (bytes.length > chunkSize || fromByteArray(bytes) !== data)
    throw new ToolArgumentError('Invalid Base64 or oversized chunk');
  return bytes;
}

export class UploadSession {
  private pending?: Pending;
  private directory = new Directory(Paths.cache, 'mcp-equipment-uploads');

  constructor() {
    // Only the active listener owns this directory. Clear interrupted transfers.
    discard(this.directory);
    this.directory.create({ intermediates: true });
  }

  dispose() {
    const previous = this.pending;
    this.pending = undefined;
    removeCacheFile(previous?.file);
  }

  private start(equipmentId: string, kind: AttachmentUpload['kind']) {
    const id = uuid.v4();
    const file = new File(this.directory, id);
    file.create({ intermediates: true });
    this.dispose();
    this.pending = { id, file, equipmentId, kind };
  }

  async append(args: AttachmentUpload, check: () => void): Promise<UploadResult> {
    check();
    const { equipmentId, kind, data, uploadId, offset, more } = args;
    const target = equipment(equipmentId);
    const bytes = decodeChunk(data);
    if (uploadId === undefined) {
      if (offset !== 0) throw new ToolArgumentError('First offset must be zero');
      this.start(equipmentId, kind);
    }
    const pending = this.pending;
    if (
      !pending ||
      (uploadId !== undefined && pending.id !== uploadId) ||
      pending.equipmentId !== equipmentId ||
      pending.kind !== kind ||
      pending.file.size !== offset
    )
      throw new ToolArgumentError('Unknown upload or wrong chunk offset');
    const { file, id } = pending;
    const size = offset + bytes.length;
    try {
      if (size > maxSize) throw new ToolArgumentError('Attachment exceeds 32 MiB');
      const handle = file.open(FileMode.ReadWrite);
      try {
        handle.offset = offset;
        handle.writeBytesSync(bytes);
      } finally {
        handle.close();
      }
      if (file.size !== size) throw Error('Incomplete file write');
    } catch (error) {
      this.dispose();
      throw error;
    }
    if (more) return { uploadId: id, nextOffset: size };
    this.pending = undefined;
    return this.finish(pending, target, check);
  }

  private async finish(
    { file, id, kind, equipmentId }: Pending,
    { book, item }: ReturnType<typeof equipment>,
    check: () => void,
  ): Promise<UploadResult> {
    let source = file;
    try {
      const handle = file.open(FileMode.ReadOnly);
      let ext: string;
      try {
        ext = extension(handle.readBytesSync(Math.min(8, file.size)), kind);
      } finally {
        handle.close();
      }
      source = await validatedFile(file, ext);
      const savedSize = source.size;
      if (!savedSize || savedSize > maxSize) throw new ToolArgumentError('Invalid attachment size');
      const path = `attachments/${kind === 'photo' ? 'equipment' : 'receipts'}/${id}.${ext}`;
      const files = [...(item.files ?? []), path];
      const items = book.items.map((i) => (i === item ? { ...i, files } : i));
      await saveEquipment(book, { ...book, items }, { [path]: source }, check);
      return { equipmentId, path, size: savedSize };
    } finally {
      if (source !== file) removeCacheFile(source);
      removeCacheFile(file);
    }
  }
}
