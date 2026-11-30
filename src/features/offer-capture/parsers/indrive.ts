import type { ExpoOfferOcrResult } from '../../../../modules/expo-offer-ocr/src/ExpoOfferOcr.types';
import type { OfferParserOptions, ParsedRideOffer } from './types';
import { parsePlatformOffer } from './platform-parser.ts';

export function parseInDriveOffer(
  recognition: ExpoOfferOcrResult,
  options: OfferParserOptions = {},
): ParsedRideOffer {
  return parsePlatformOffer('indrive', recognition, options);
}
