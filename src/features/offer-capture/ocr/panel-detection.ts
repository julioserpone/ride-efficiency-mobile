export type ImageDimensions = {
  width: number;
  height: number;
};

export type OfferCropRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type CropFallback = 'bottom_half' | 'card';

export type PanelDetection = {
  cropRect: OfferCropRect;
  detected: boolean;
};

const CENTRAL_WIDTH_RATIO = 0.8;
const MAX_ROW_SAMPLES = 120;
const NEAR_WHITE_LUMINANCE = 0.95;
const PANEL_WHITENESS_THRESHOLD = 0.6;
const MINIMUM_PANEL_HEIGHT_RATIO = 0.1;
const PANEL_PADDING_PX = 2;

export function getRowWhiteness(
  rgba: Uint8Array,
  dimensions: ImageDimensions,
): number[] {
  const { width, height } = dimensions;

  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('Image dimensions must be positive integers.');
  }

  if (rgba.length !== width * height * 4) {
    throw new RangeError('RGBA pixel data does not match the image dimensions.');
  }

  const left = Math.round((width * (1 - CENTRAL_WIDTH_RATIO)) / 2);
  const right = width - left;
  const columnStep = Math.max(1, Math.floor((right - left) / MAX_ROW_SAMPLES));
  const rows: number[] = [];

  for (let y = 0; y < height; y++) {
    let whitePixels = 0;
    let samples = 0;

    for (let x = left; x < right; x += columnStep) {
      const offset = (y * width + x) * 4;
      const luminance =
        (0.299 * rgba[offset] + 0.587 * rgba[offset + 1] + 0.114 * rgba[offset + 2]) / 255;

      if (luminance >= NEAR_WHITE_LUMINANCE) {
        whitePixels++;
      }

      samples++;
    }

    rows.push(samples > 0 ? whitePixels / samples : 0);
  }

  return rows;
}

export function detectOfferPanel(
  dimensions: ImageDimensions,
  rowWhiteness: number[],
  fallback: CropFallback = 'bottom_half',
): PanelDetection {
  const { width, height } = dimensions;

  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new RangeError('Image dimensions must be positive integers.');
  }

  if (rowWhiteness.length === 0 || rowWhiteness.some((value) => !Number.isFinite(value))) {
    throw new RangeError('Row whiteness data must contain finite values.');
  }

  let bestStart: number | null = null;
  let bestEnd = -1;
  let runStart: number | null = null;

  const considerRun = (start: number, end: number) => {
    if (bestStart === null || end - start > bestEnd - bestStart) {
      bestStart = start;
      bestEnd = end;
    }
  };

  for (let row = 0; row < rowWhiteness.length; row++) {
    const isPanelRow = rowWhiteness[row] >= PANEL_WHITENESS_THRESHOLD;

    if (isPanelRow && runStart === null) {
      runStart = row;
    } else if (!isPanelRow && runStart !== null) {
      considerRun(runStart, row - 1);
      runStart = null;
    }
  }

  if (runStart !== null) {
    considerRun(runStart, rowWhiteness.length - 1);
  }

  const rowScale = height / rowWhiteness.length;
  const minimumPanelHeight = Math.max(16, Math.round(height * MINIMUM_PANEL_HEIGHT_RATIO));

  if (
    bestStart !== null &&
    (bestEnd - bestStart + 1) * rowScale >= minimumPanelHeight
  ) {
    const top = Math.max(0, Math.round(bestStart * rowScale) - PANEL_PADDING_PX);
    const bottom = Math.min(
      height - 1,
      Math.round((bestEnd + 1) * rowScale) - 1 + PANEL_PADDING_PX,
    );

    return {
      cropRect: { left: 0, top, width, height: bottom - top + 1 },
      detected: true,
    };
  }

  const topRatio = fallback === 'card' ? 0.55 : 0.5;
  const heightRatio = fallback === 'card' ? 0.45 : 0.5;
  const top = Math.round(height * topRatio);
  const cropHeight = Math.max(1, Math.min(height - top, Math.round(height * heightRatio)));

  return {
    cropRect: { left: 0, top, width, height: cropHeight },
    detected: false,
  };
}

export function calculatePanelScale(
  cropRect: Pick<OfferCropRect, 'width' | 'height'>,
  requestedScale = 2.5,
  maxSide = 2400,
): number {
  if (
    !Number.isFinite(requestedScale) ||
    !Number.isFinite(maxSide) ||
    cropRect.width < 1 ||
    cropRect.height < 1
  ) {
    throw new RangeError('Crop dimensions must be positive and scale settings must be finite.');
  }

  let scale = Math.max(1, requestedScale);
  const largestSide = Math.max(cropRect.width, cropRect.height);

  if (maxSide > 0 && largestSide * scale > maxSide) {
    scale = maxSide / largestSide;
  }

  return Number(Math.max(1, scale).toFixed(4));
}
