// AI-generated (Claude)
import type { ImageRef } from 'expo-image-manipulator';

export const imageBounds = { maxWidth: 2560, maxHeight: 2560 };

export async function withEquipmentImage<T>(
  uri: string,
  processImage: (image: ImageRef) => Promise<T>,
) {
  const { ImageManipulator } = await import('expo-image-manipulator');
  const context = ImageManipulator.manipulate(uri, imageBounds);
  try {
    const image = await context.renderAsync();
    try {
      return await processImage(image);
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}
