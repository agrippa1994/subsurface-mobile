// AI-generated (Claude)
// Letting the diver pick something to attach to equipment.

import { uuid } from 'expo';
import { File } from 'expo-file-system';

import { t } from '@/i18n';
import { attachmentPath, MAX_ATTACHMENT_BYTES } from '@/models/attachments';
import { typeOfFile } from './attachments';
import { withEquipmentImage } from './equipment-image';
import { pickFile, withPickedFile } from './pick-file';

/** Where a photo comes from. A receipt is a file, a PDF or a picture. */
export type AttachmentSource = 'photos' | 'files' | 'receipt';

/**
 * The file the diver picked, and the path it is to have in the book. Null if nothing was
 * picked. Throws, in the diver's words, if it cannot be attached.
 */
export async function pickAttachment(
  source: AttachmentSource,
): Promise<{ path: string; file: File } | null> {
  const kind = source === 'receipt' ? 'receipt' : 'photo';
  const file = await picked(source);
  if (file === null) return null;
  if ((file.size ?? 0) > MAX_ATTACHMENT_BYTES) throw new Error(t('gear.photo.tooLarge'));
  const type = typeOfFile(file, kind);
  if (type === null) throw new Error(t('gear.photo.invalid'));
  return { path: attachmentPath(kind, `${uuid.v4()}.${type}`), file };
}

async function picked(source: AttachmentSource): Promise<File | null> {
  switch (source) {
    case 'photos': {
      const { launchImageLibraryAsync } = await import('expo-image-picker');
      const result = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      return result.canceled ? null : asJpeg(result.assets[0].uri);
    }
    case 'files':
      return withPickedFile('image/*', (file) => asJpeg(file.uri));
    case 'receipt': {
      const receipt = await pickFile(['application/pdf', 'image/*']);
      // As it is, if other programs read it too. A phone's HEIC is not such a file.
      return receipt && (typeOfFile(receipt.file, 'receipt') ? receipt.file : asJpeg(receipt.file.uri));
    }
  }
}

/** The original may be HEIC even when its filename says JPEG. */
function asJpeg(uri: string): Promise<File> {
  return withEquipmentImage(uri, async (image) => {
    const { SaveFormat } = await import('expo-image-manipulator');
    const jpeg = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.88 });
    return new File(jpeg.uri);
  });
}
