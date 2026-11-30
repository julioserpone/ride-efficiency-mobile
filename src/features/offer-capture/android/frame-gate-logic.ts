import {
  detectOfferPanel,
  getRowColorCoverage,
  type CropFallback,
  type ImageDimensions,
  type OfferCropRect,
} from '../ocr/panel-detection.ts';

const HASH_WIDTH = 9;
const HASH_HEIGHT = 8;
const MAX_HAMMING_DISTANCE = 8;
const MINIMUM_GATE_PANEL_HEIGHT_RATIO = 0.05;
const MINIMUM_PANEL_TOP_RATIO = 0.5;
const MAXIMUM_PANEL_HEIGHT_RATIO = 0.5;

export type FrameGateDecision =
  | {
      shouldProcess: false;
      reason: 'busy';
    }
  | {
      shouldProcess: true;
      reason: 'changed';
      hash: string;
      cropRect: OfferCropRect;
      hammingDistance: number | null;
    }
  | {
      shouldProcess: false;
      reason: 'duplicate' | 'panel_not_detected';
      hash?: string;
      cropRect: OfferCropRect;
      hammingDistance?: number;
    };

export function evaluateFramePixels(
  rgba: Uint8Array,
  sampleDimensions: ImageDimensions,
  imageDimensions: ImageDimensions,
  previousHash: string | null,
  fallback: CropFallback = 'bottom_half',
): FrameGateDecision {
  const rowCoverage = getRowColorCoverage(rgba, sampleDimensions);
  const panel = detectOfferPanel(
    imageDimensions,
    rowCoverage.whiteness,
    fallback,
    rowCoverage.darkness,
    MINIMUM_GATE_PANEL_HEIGHT_RATIO,
  );
  const minimumTop = Math.round(imageDimensions.height * MINIMUM_PANEL_TOP_RATIO);
  const maximumHeight = Math.floor(imageDimensions.height * MAXIMUM_PANEL_HEIGHT_RATIO);
  const minimumSignalHeight = Math.max(16, Math.round(imageDimensions.height * 0.05));
  const hasPanelSignal =
    hasEligiblePanelSignal(
      rowCoverage.strongWhiteness,
      imageDimensions,
      sampleDimensions.height,
      minimumSignalHeight,
    ) ||
    hasEligiblePanelSignal(
      rowCoverage.darkness,
      imageDimensions,
      sampleDimensions.height,
      minimumSignalHeight,
    );

  if (
    !panel.detected ||
    panel.cropRect.top < minimumTop ||
    panel.cropRect.height > maximumHeight ||
    !hasPanelSignal
  ) {
    return {
      shouldProcess: false,
      reason: 'panel_not_detected',
      cropRect: panel.cropRect,
    };
  }

  const hash = differenceHash(rgba, sampleDimensions, imageDimensions, panel.cropRect);
  const hammingDistance = previousHash === null ? null : getHammingDistance(previousHash, hash);

  if (hammingDistance !== null && hammingDistance <= MAX_HAMMING_DISTANCE) {
    return {
      shouldProcess: false,
      reason: 'duplicate',
      hash,
      cropRect: panel.cropRect,
      hammingDistance,
    };
  }

  return {
    shouldProcess: true,
    reason: 'changed',
    hash,
    cropRect: panel.cropRect,
    hammingDistance,
  };
}

function hasEligiblePanelSignal(
  rowCoverage: number[],
  imageDimensions: ImageDimensions,
  sampleHeight: number,
  minimumSignalHeight: number,
): boolean {
  const rowScale = imageDimensions.height / sampleHeight;
  const minimumTop = Math.round(imageDimensions.height * MINIMUM_PANEL_TOP_RATIO);
  const maximumHeight = Math.floor(imageDimensions.height * MAXIMUM_PANEL_HEIGHT_RATIO);
  let runStart: number | null = null;

  for (let row = 0; row <= rowCoverage.length; row++) {
    const isPanelRow = row < rowCoverage.length && rowCoverage[row] >= 0.6;

    if (isPanelRow && runStart === null) {
      runStart = row;
    } else if (!isPanelRow && runStart !== null) {
      const top = Math.round(runStart * rowScale);
      const height = Math.round((row - runStart) * rowScale);

      if (top >= minimumTop && height >= minimumSignalHeight && height <= maximumHeight) {
        return true;
      }

      runStart = null;
    }
  }

  return false;
}

function differenceHash(
  rgba: Uint8Array,
  sampleDimensions: ImageDimensions,
  imageDimensions: ImageDimensions,
  cropRect: OfferCropRect,
): string {
  const left = Math.floor((cropRect.left * sampleDimensions.width) / imageDimensions.width);
  const top = Math.floor((cropRect.top * sampleDimensions.height) / imageDimensions.height);
  const cropWidth = Math.max(
    1,
    Math.round((cropRect.width * sampleDimensions.width) / imageDimensions.width),
  );
  const cropHeight = Math.max(
    1,
    Math.round((cropRect.height * sampleDimensions.height) / imageDimensions.height),
  );
  const luminance = Array.from({ length: HASH_HEIGHT }, () => Array<number>(HASH_WIDTH).fill(0));

  for (let row = 0; row < HASH_HEIGHT; row++) {
    const yStart = top + Math.floor((row * cropHeight) / HASH_HEIGHT);
    const yEnd = Math.max(yStart + 1, top + Math.floor(((row + 1) * cropHeight) / HASH_HEIGHT));

    for (let column = 0; column < HASH_WIDTH; column++) {
      const xStart = left + Math.floor((column * cropWidth) / HASH_WIDTH);
      const xEnd = Math.max(xStart + 1, left + Math.floor(((column + 1) * cropWidth) / HASH_WIDTH));
      let total = 0;
      let samples = 0;

      for (let y = yStart; y < Math.min(yEnd, sampleDimensions.height); y++) {
        for (let x = xStart; x < Math.min(xEnd, sampleDimensions.width); x++) {
          const offset = (y * sampleDimensions.width + x) * 4;
          total += 0.299 * rgba[offset] + 0.587 * rgba[offset + 1] + 0.114 * rgba[offset + 2];
          samples++;
        }
      }

      luminance[row][column] = samples > 0 ? total / samples : 0;
    }
  }

  const bits: number[] = [];

  for (let row = 0; row < HASH_HEIGHT; row++) {
    for (let column = 0; column < HASH_WIDTH - 1; column++) {
      bits.push(luminance[row][column] > luminance[row][column + 1] ? 1 : 0);
    }
  }

  return Array.from({ length: 16 }, (_, index) => {
    const value = bits.slice(index * 4, index * 4 + 4).reduce((sum, bit) => sum * 2 + bit, 0);
    return value.toString(16);
  }).join('');
}

function getHammingDistance(left: string, right: string): number {
  if (!/^[\da-f]{16}$/i.test(left) || !/^[\da-f]{16}$/i.test(right)) {
    throw new RangeError('Frame hashes must be 64-bit hexadecimal values.');
  }

  let distance = 0;

  for (let index = 0; index < left.length; index++) {
    let differingBits = Number.parseInt(left[index], 16) ^ Number.parseInt(right[index], 16);

    while (differingBits > 0) {
      differingBits &= differingBits - 1;
      distance++;
    }
  }

  return distance;
}
