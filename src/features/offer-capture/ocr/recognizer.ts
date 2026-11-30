import ExpoOfferOcrModule from '../../../../modules/expo-offer-ocr/src/ExpoOfferOcrModule';

export type {
  ExpoOfferOcrResult,
  OcrBounds,
  OcrLine,
} from '../../../../modules/expo-offer-ocr/src/ExpoOfferOcr.types';

export async function recognizeOfferText(frameUri: string) {
  if (!frameUri.trim()) {
    throw new Error('An image URI is required for on-device text recognition.');
  }

  return ExpoOfferOcrModule.recognize(frameUri);
}
