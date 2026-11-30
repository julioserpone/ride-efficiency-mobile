import { Buffer } from 'buffer';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';
import { PNG } from 'pngjs/browser';
import { Platform } from 'react-native';
import {
  calculatePanelScale,
  detectOfferPanel,
  getRowWhiteness,
  type OfferCropRect,
} from '@/features/offer-capture/ocr/panel-detection';

const MAX_SAMPLE_WIDTH = 120;

export type PreprocessOfferImageOptions = {
  platformHint?: 'uber' | 'didi' | 'indrive';
  scale?: number;
  maxSide?: number;
};

export type PreprocessedOfferImage = {
  sourceUri: string;
  uri: string;
  cropRect: OfferCropRect;
  scale: number;
  warnings: string[];
  cleanup: () => void;
};

export async function preprocessOfferImage(
  sourceUri: string,
  options: PreprocessOfferImageOptions = {},
): Promise<PreprocessedOfferImage> {
  if (!sourceUri.trim()) {
    throw new Error('An image URI is required for preprocessing.');
  }

  const sourceContext = ImageManipulator.manipulate(sourceUri);
  let source;

  try {
    source = await sourceContext.renderAsync();
    const dimensions = { width: source.width, height: source.height };
    const sampleWidth = Math.min(dimensions.width, MAX_SAMPLE_WIDTH);
    const sampleContext = ImageManipulator.manipulate(source).resize({
      width: sampleWidth,
      height: dimensions.height,
    });
    let sample;
    let sampleResult;

    try {
      sample = await sampleContext.renderAsync();
      sampleResult = await sample.saveAsync({
        format: SaveFormat.PNG,
        compress: 1,
        base64: true,
      });
    } finally {
      releaseImage(sample);
      sampleContext.release();
    }

    let panel;

    try {
      if (!sampleResult.base64) {
        throw new Error('Image preprocessing could not read the downscaled image pixels.');
      }

      const decoded = PNG.sync.read(Buffer.from(sampleResult.base64, 'base64'));

      if (decoded.width !== sampleWidth || decoded.height !== dimensions.height) {
        throw new Error('The image decoder returned unexpected sample dimensions.');
      }

      panel = detectOfferPanel(
        dimensions,
        getRowWhiteness(decoded.data, { width: decoded.width, height: decoded.height }),
        options.platformHint === 'didi' ? 'card' : 'bottom_half',
      );
    } finally {
      deleteTemporaryFile(sampleResult.uri);
    }

    const scale = calculatePanelScale(panel.cropRect, options.scale, options.maxSide);
    const outputWidth = Math.max(1, Math.round(panel.cropRect.width * scale));
    const outputHeight = Math.max(1, Math.round(panel.cropRect.height * scale));
    const processedContext = ImageManipulator.manipulate(source)
      .crop({
        originX: panel.cropRect.left,
        originY: panel.cropRect.top,
        width: panel.cropRect.width,
        height: panel.cropRect.height,
      })
      .resize({ width: outputWidth, height: outputHeight });
    let processed;
    let result;

    try {
      processed = await processedContext.renderAsync();
      result = await processed.saveAsync({
        format: SaveFormat.PNG,
        compress: 1,
      });
    } finally {
      releaseImage(processed);
      processedContext.release();
    }

    let cleaned = false;

    return {
      sourceUri,
      uri: result.uri,
      cropRect: panel.cropRect,
      scale,
      warnings: panel.detected ? [] : ['panel_not_detected'],
      cleanup: () => {
        if (!cleaned) {
          deleteTemporaryFile(result.uri);
          cleaned = true;
        }
      },
    };
  } finally {
    releaseImage(source);
    sourceContext.release();
  }
}

function releaseImage(image: ImageRef | undefined): void {
  if (!image) {
    return;
  }

  if (Platform.OS === 'web' && 'uri' in image && typeof image.uri === 'string') {
    revokeObjectUrl(image.uri);
  }

  image.release();
}

function deleteTemporaryFile(uri: string): void {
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
