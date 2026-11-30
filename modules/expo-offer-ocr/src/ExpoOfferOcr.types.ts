export type OcrBounds = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type OcrLine = {
  text: string;
  confidence: number;
  bounds: OcrBounds | null;
};

export type ExpoOfferOcrResult = {
  text: string;
  lines: OcrLine[];
  engine: 'ml_kit_text_v2' | 'vision';
};

export type ExpoOfferOcrModuleEvents = Record<string, never>;
