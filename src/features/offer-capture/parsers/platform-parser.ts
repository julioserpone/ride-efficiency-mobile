import type { ExpoOfferOcrResult } from '../../../../modules/expo-offer-ocr/src/ExpoOfferOcr.types';
import type { OfferParserOptions, OfferPlatform, ParsedRideOffer } from './types';
import {
  applyAvailability,
  applyServiceType,
  createBaseOffer,
  getParserLines,
} from './shared.ts';

export function parsePlatformOffer(
  platform: Exclude<OfferPlatform, 'custom'>,
  recognition: ExpoOfferOcrResult,
  options: OfferParserOptions = {},
): ParsedRideOffer {
  const lines = getParserLines(recognition);
  const offer = createBaseOffer(platform, recognition, options, lines);

  applyServiceType(offer, lines, options);
  applyAvailability(offer, lines);

  return offer;
}
