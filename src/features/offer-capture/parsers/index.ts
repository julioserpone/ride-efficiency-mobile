import type { ExpoOfferOcrResult } from '../../../../modules/expo-offer-ocr/src/ExpoOfferOcr.types';
import type { OfferParserOptions, OfferPlatform, ParsedRideOffer } from './types';
import { addWarning, createBaseOffer, getParserLines, normalizeOcrText } from './shared.ts';
import { parseDidiOffer } from './didi.ts';
import { parseInDriveOffer } from './indrive.ts';
import { parseUberOffer } from './uber.ts';

const PLATFORM_ALIASES: Record<Exclude<OfferPlatform, 'custom'>, string[]> = {
  uber: ['uber', 'uberx', 'uber x'],
  didi: ['didi', 'di di', 'didi express', 'express nuevo'],
  indrive: ['indrive', 'in drive'],
};

const NON_OFFER_SCREENS: Record<Exclude<OfferPlatform, 'custom'>, string[]> = {
  uber: [],
  didi: ['centro de viajes', 'no hay mas solicitudes'],
  indrive: [],
};

export function parseOfferRecognition(
  recognition: ExpoOfferOcrResult,
  options: OfferParserOptions = {},
): ParsedRideOffer {
  const lines = getParserLines(recognition);
  const platform = options.platformHint ?? detectPlatform(lines.map((line) => line.text).join(' '), options);

  let offer: ParsedRideOffer;
  switch (platform) {
    case 'uber':
      offer = parseUberOffer(recognition, options);
      break;
    case 'didi':
      offer = parseDidiOffer(recognition, options);
      break;
    case 'indrive':
      offer = parseInDriveOffer(recognition, options);
      break;
    case 'custom':
      offer = createBaseOffer(platform, recognition, options, lines);
      offer.status = 'review_required';
      offer.error_code = offer.error_code ?? 'platform_unrecognized';
      addWarning(offer, 'platform_unrecognized');
      break;
  }

  const normalizedText = normalizeOcrText(lines.map((line) => line.text).join(' '));
  if (
    platform !== 'custom' &&
    NON_OFFER_SCREENS[platform].some((phrase) => normalizedText.includes(phrase))
  ) {
    offer.status = 'rejected';
    offer.error_code = 'not_an_offer';
    addWarning(offer, 'not_an_offer');
  }

  return offer;
}

function detectPlatform(text: string, options: OfferParserOptions): OfferPlatform {
  const normalizedText = normalizeOcrText(text);

  for (const platform of ['uber', 'didi', 'indrive'] as const) {
    const catalogAliases = options.serviceCatalog?.catalog[platform]?.aliases ?? [];
    const aliases = [...catalogAliases, ...PLATFORM_ALIASES[platform]];
    if (aliases.some((alias) => containsPhrase(normalizedText, normalizeOcrText(alias)))) {
      return platform;
    }
  }

  return 'custom';
}

function containsPhrase(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `);
}

export { parseDidiOffer } from './didi.ts';
export { parseInDriveOffer } from './indrive.ts';
export { parseUberOffer } from './uber.ts';
export type {
  OfferAvailability,
  OfferConfidenceField,
  OfferParserOptions,
  OfferPlatform,
  ParsedRideOffer,
} from './types';
