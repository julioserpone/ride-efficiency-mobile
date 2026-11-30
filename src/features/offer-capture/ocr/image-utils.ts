import { File } from 'expo-file-system';
import { Platform } from 'react-native';
import type { ImageRef } from 'expo-image-manipulator';

export function releaseImage(image: ImageRef | undefined): void {
  if (!image) {
    return;
  }

  if (Platform.OS === 'web' && 'uri' in image && typeof image.uri === 'string') {
    revokeObjectUrl(image.uri);
  }

  image.release();
}

export function deleteTemporaryFile(uri: string): void {
  if (Platform.OS === 'web') {
    revokeObjectUrl(uri);
    return;
  }

  const file = new File(uri);

  if (file.exists) {
    file.delete();
  }
}

function revokeObjectUrl(uri: string): void {
  if (uri.startsWith('blob:')) {
    URL.revokeObjectURL(uri);
  }
}
