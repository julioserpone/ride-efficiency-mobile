import { Buffer } from 'buffer';
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';
import { PNG } from 'pngjs/browser';
import {
  type CropFallback,
  type ImageDimensions,
} from '@/features/offer-capture/ocr/panel-detection';
import { deleteTemporaryFile, releaseImage } from '@/features/offer-capture/ocr/image-utils';
import { evaluateFramePixels, type FrameGateDecision } from './frame-gate-logic';

const MAX_SAMPLE_WIDTH = 120;

export type CapturedFrame = {
  uri: string;
  width: number;
  height: number;
};

export class OfferFrameGate {
  private lastProcessedHash: string | null = null;
  private isEvaluating = false;

  reset(): void {
    this.lastProcessedHash = null;
  }

  async evaluate(
    frame: CapturedFrame,
    fallback: CropFallback = 'bottom_half',
  ): Promise<FrameGateDecision> {
    if (!frame.uri.trim()) {
      throw new Error('A frame URI is required for frame gating.');
    }

    if (
      !Number.isInteger(frame.width) ||
      !Number.isInteger(frame.height) ||
      frame.width < 1 ||
      frame.height < 1
    ) {
      throw new RangeError('Frame dimensions must be positive integers.');
    }

    if (this.isEvaluating) {
      return { shouldProcess: false, reason: 'busy' };
    }

    const sourceContext = ImageManipulator.manipulate(frame.uri);
    this.isEvaluating = true;
    let source: ImageRef | undefined;

    try {
      source = await sourceContext.renderAsync();
      const imageDimensions: ImageDimensions = { width: source.width, height: source.height };

      if (source.width !== frame.width || source.height !== frame.height) {
        throw new Error('Captured frame dimensions do not match the decoded image.');
      }

      const sampleWidth = Math.min(source.width, MAX_SAMPLE_WIDTH);
      const sampleContext = ImageManipulator.manipulate(source).resize({
        width: sampleWidth,
        height: source.height,
      });
      let sample: ImageRef | undefined;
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

      try {
        if (!sampleResult.base64) {
          throw new Error('Frame gating could not read the downscaled image pixels.');
        }

        const decoded = PNG.sync.read(Buffer.from(sampleResult.base64, 'base64'));

        if (decoded.width !== sampleWidth || decoded.height !== source.height) {
          throw new Error('The frame decoder returned unexpected sample dimensions.');
        }

        const decision = evaluateFramePixels(
          decoded.data,
          { width: decoded.width, height: decoded.height },
          imageDimensions,
          this.lastProcessedHash,
          fallback,
        );

        if (decision.reason === 'panel_not_detected') {
          this.lastProcessedHash = null;
        } else if (decision.shouldProcess) {
          this.lastProcessedHash = decision.hash;
        }

        return decision;
      } finally {
        deleteTemporaryFile(sampleResult.uri);
      }
    } finally {
      releaseImage(source);
      sourceContext.release();
      this.isEvaluating = false;
    }
  }
}
