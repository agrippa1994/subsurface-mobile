// AI-generated (Claude)
import { getDocumentAsync } from 'expo-document-picker';

export type Source = 'photos' | 'files' | 'receipt';

export async function pickAttachment(source: Source) {
  let uri: string;
  if (source === 'photos') {
    const { launchImageLibraryAsync } = await import('expo-image-picker');
    const result = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.canceled) return;
    uri = result.assets[0].uri;
  } else {
    const result = await getDocumentAsync({
      type: source === 'receipt' ? ['application/pdf', 'image/*'] : 'image/*',
      copyToCacheDirectory: true,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (source === 'receipt') {
      return { uri: asset.uri, extension: asset.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '' };
    }
    uri = asset.uri;
  }
  // Decode before encoding. A library asset can be HEIC even when its filename says JPEG.
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  const context = ImageManipulator.manipulate(uri, { maxWidth: 2560, maxHeight: 2560 });
  try {
    const image = await context.renderAsync();
    try {
      const jpeg = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.88 });
      return { uri: jpeg.uri, extension: '.jpg' };
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}
