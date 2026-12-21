// AI-generated (Claude)
import { withEquipmentImage } from './equipment-image';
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
  // The original may be HEIC even when its filename says JPEG.
  return withEquipmentImage(uri, async (image) => {
    const { SaveFormat } = await import('expo-image-manipulator');
    const jpeg = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.88 });
    return { uri: jpeg.uri, extension: '.jpg' };
  });
}
