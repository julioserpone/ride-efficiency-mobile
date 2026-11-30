import type { ExpoOfferOcrResult } from '../../../../modules/expo-offer-ocr/src/ExpoOfferOcr.types';
import type { OfferParserOptions, ParsedRideOffer } from './types';
import { parsePlatformOffer } from './platform-parser.ts';

export function parseUberOffer(
  recognition: ExpoOfferOcrResult,
  options: OfferParserOptions = {},
): ParsedRideOffer {
  return parsePlatformOffer('uber', recognition, options);
}
