import type { ExpoOfferOcrResult } from '../../../../modules/expo-offer-ocr/src/ExpoOfferOcr.types';
import type {
  DistancePair,
  OfferAvailability,
  OfferParserOptions,
  OfferPlatform,
  ParsedRideOffer,
  ParserLine,
} from './types';

const SERVICE_ALIASES: Record<Exclude<OfferPlatform, 'custom'>, Record<string, string[]>> = {
  uber: {
    uberx_priority: ['uberx priority', 'uber priority', 'priority'],
    uberx_share: ['uberx share', 'uber share', 'uber juntos', 'juntos'],
    comfort_electric: ['uber comfort electric', 'comfort electric'],
    black_suv: ['uber black suv', 'black suv'],
    uberx: ['uberx', 'uber x'],
    comfort: ['uber comfort', 'comfort'],
    black: ['uber black', 'black'],
    xl: ['uberxl', 'uber xl'],
    pet: ['uber pet', 'pet'],
    electric: ['uber electric', 'electric'],
    van: ['uber van', 'van'],
    taxi: ['uber taxi'],
    reserve: ['uber reserve', 'reserve'],
    connect: ['uber connect', 'connect'],
    intercity: ['uber intercity', 'interurbano'],
    moto: ['uber moto', 'moto'],
    auto: ['uber auto', 'auto rickshaw'],
  },
  didi: {
    express: ['express nuevo', 'didi express', 'express'],
    set_your_fare: ['set your fare', 'establece tu tarifa'],
    scheduled: ['programado', 'scheduled', 'priority'],
    comfort: ['didi comfort', 'comfort'],
    taxi: ['didi taxi', 'taxi'],
    moto: ['didi moto', 'moto'],
  },
  indrive: {
    city: ['indrive city', 'city', 'ciudad'],
    intercity: ['indrive intercity', 'intercity', 'interurbano'],
    courier: ['indrive courier', 'courier', 'envio'],
  },
};

const AVAILABILITY_ALIASES: Record<Exclude<OfferPlatform, 'custom'>, [OfferAvailability, string][]> = {
  uber: [
    ['available_trip', 'available trip'],
    ['available_trip', 'viaje disponible'],
    ['exclusive', 'exclusive'],
    ['exclusive', 'exclusivo'],
    ['exclusive', 'exclusiva'],
    ['priority', 'priority pickup'],
    ['priority', 'viaje prioritario'],
    ['set_your_fare', 'set your fare'],
    ['set_your_fare', 'establece tu tarifa'],
  ],
  didi: [
    ['available_trip', 'available trip'],
    ['available_trip', 'viaje disponible'],
    ['exclusive', 'exclusive'],
    ['exclusive', 'exclusivo'],
    ['exclusive', 'exclusiva'],
    ['priority', 'priority pickup'],
    ['priority', 'viaje prioritario'],
    ['set_your_fare', 'set your fare'],
    ['set_your_fare', 'establece tu tarifa'],
    ['metered', 'taximetro'],
    ['metered', 'metered'],
  ],
  indrive: [
    ['available_trip', 'available trip'],
    ['available_trip', 'viaje disponible'],
    ['exclusive', 'exclusive'],
    ['exclusive', 'exclusivo'],
    ['exclusive', 'exclusiva'],
    ['priority', 'priority pickup'],
    ['set_your_fare', 'set your fare'],
    ['set_your_fare', 'establece tu tarifa'],
  ],
};

const NON_ADDRESS_LABELS = [
  'pago',
  'cash',
  'rechazo permitido',
  'identidad digital',
  'digital identity',
  'viaje disponible',
  'available trip',
  'viaje prioritario',
  'priority pickup',
  'exclusivo',
  'exclusiva',
  'exclusive',
  'set your fare',
  'establece tu tarifa',
  'express',
  'no hay mas solicitudes',
  'no more requests',
  'taximetro',
  'metered',
  'uber',
  'uberx',
  'didi',
  'indrive',
  'comfort',
  'black',
  'taxi',
  'moto',
  'van',
  'electric',
  'reserve',
  'connect',
  'programado',
  'scheduled',
] as const;

export function normalizeOcrText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function getParserLines(recognition: ExpoOfferOcrResult): ParserLine[] {
  const lines = recognition.lines
    .map((line, index) => {
      if (!Number.isFinite(line.confidence) || line.confidence < 0 || line.confidence > 1) {
        throw new RangeError('OCR line confidence must be between 0 and 1.');
      }

      return { ...line, text: line.text.trim(), index };
    })
    .filter((line) => line.text.length > 0);

  if (recognition.text.trim() && lines.length === 0) {
    throw new Error('OCR returned text without line metadata.');
  }

  return lines;
}

export function createBaseOffer(
  platform: OfferPlatform,
  recognition: ExpoOfferOcrResult,
  options: OfferParserOptions,
  lines: ParserLine[],
): ParsedRideOffer {
  const currencyCode = options.currencyCode ?? 'USD';

  if (!/^[A-Z]{3}$/.test(currencyCode)) {
    throw new RangeError('Currency code must be a three-letter uppercase ISO code.');
  }

  const confidence: ParsedRideOffer['confidence'] = {};
  const warnings: string[] = [];
  const fare = findMoney(lines, false);
  const surge = findMoney(lines, true);
  const pairs = findDistancePairs(lines);
  const explicitTrip = pairs.find((pair) => pair.isTrip);
  const tripPair = explicitTrip ?? pairs[1] ?? null;
  const pickupPair = pairs.find((pair) => pair !== tripPair) ?? null;

  if (!fare) {
    warnings.push('missing_fare');
  } else {
    confidence.offered_fare = fare.line.confidence;
  }

  if (surge) {
    confidence.surge_amount = surge.line.confidence;
  }

  if (pairs.length === 1 && !explicitTrip) {
    warnings.push('distance_ambiguous');
  }

  const rider = findRiderRating(lines);
  if (rider) {
    confidence.rider_rating = rider.line.confidence;
    confidence.rider_trip_count = rider.line.confidence;
  }

  const riderVerifiedLine = lines.find((line) =>
    /identidad digital verificada|digital identity verified/.test(normalizeOcrText(line.text)),
  );
  const pickupAddress = pickupPair ? findAddressAfter(pickupPair, pairs, lines) : null;
  const destinationAddress =
    platform === 'uber' && tripPair
      ? findUberDestinationBefore(tripPair, pickupPair, lines)
      : tripPair
        ? findAddressAfter(tripPair, pairs, lines)
        : null;

  if (pickupPair) {
    confidence.estimated_pickup_duration_minutes = pickupPair.line.confidence;
    confidence.pickup_distance_km = pickupPair.line.confidence;
  }

  if (tripPair) {
    confidence.estimated_duration_minutes = tripPair.line.confidence;
    confidence.estimated_distance_km = tripPair.line.confidence;
  }

  if (pickupAddress) {
    confidence.pickup_address = pickupAddress.line.confidence;
  }

  if (destinationAddress) {
    confidence.destination_address = destinationAddress.line.confidence;
  }

  if (riderVerifiedLine) {
    confidence.rider_verified = riderVerifiedLine.confidence;
  }

  const paymentLine = lines.find((line) =>
    /\b(?:pago en efectivo|cash)\b/.test(normalizeOcrText(line.text)),
  );
  if (paymentLine) {
    confidence.payment_method = paymentLine.confidence;
  }

  return {
    platform,
    service_type: null,
    service_type_raw: null,
    availability_type: 'unknown',
    currency_code: currencyCode,
    offered_fare: fare?.value ?? '0.00',
    surge_amount: surge?.value ?? '0.00',
    tip_amount: '0.00',
    toll_amount: '0.00',
    estimated_pickup_duration_minutes: pickupPair?.durationMinutes ?? null,
    pickup_distance_km: pickupPair?.distanceKm ?? null,
    estimated_duration_minutes: tripPair?.durationMinutes ?? null,
    estimated_distance_km: tripPair?.distanceKm ?? null,
    pickup_address: pickupAddress?.value ?? null,
    destination_address: destinationAddress?.value ?? null,
    rider_rating: rider?.rating ?? null,
    rider_trip_count: rider?.count ?? null,
    rider_verified: riderVerifiedLine ? true : null,
    payment_method: paymentLine ? 'cash' : null,
    confidence,
    warnings,
    status: fare ? 'parsed' : 'review_required',
    error_code: fare ? null : 'missing_fare',
    engine: recognition.engine,
  };
}

export function applyServiceType(
  offer: ParsedRideOffer,
  lines: ParserLine[],
  options: OfferParserOptions,
): void {
  if (offer.platform === 'custom') {
    return;
  }

  const remoteTypes = options.serviceCatalog?.catalog[offer.platform]?.service_types;
  const types = remoteTypes
    ? Object.entries(remoteTypes).map(([code, value]) => [code, [value.label, ...value.aliases]] as const)
    : Object.entries(SERVICE_ALIASES[offer.platform]);
  const candidates = types
    .flatMap(([code, aliases]) => aliases.map((alias) => ({ code, alias })))
    .sort((first, second) => normalizeOcrText(second.alias).length - normalizeOcrText(first.alias).length);

  for (const line of lines) {
    const normalizedLine = normalizeOcrText(line.text);
    const candidate = candidates.find(({ alias }) => {
      const normalizedAlias = normalizeOcrText(alias);
      return (
        normalizedLine === normalizedAlias ||
        normalizedLine.startsWith(`${normalizedAlias} `) ||
        normalizedLine.includes(` ${normalizedAlias} `) ||
        normalizedLine.endsWith(` ${normalizedAlias}`)
      );
    });

    if (candidate) {
      offer.service_type = candidate.code;
      offer.service_type_raw = line.text;
      offer.confidence.service_type = line.confidence;
      return;
    }
  }

  addWarning(offer, 'service_type_unrecognized');
}

export function applyAvailability(
  offer: ParsedRideOffer,
  lines: ParserLine[],
): void {
  if (offer.platform === 'custom') {
    return;
  }

  for (const line of lines) {
    const normalizedLine = normalizeOcrText(line.text);
    const match = AVAILABILITY_ALIASES[offer.platform].find(([, alias]) => {
      const normalizedAlias = normalizeOcrText(alias);
      return (
        normalizedLine === normalizedAlias ||
        normalizedLine.startsWith(`${normalizedAlias} `) ||
        normalizedLine.includes(` ${normalizedAlias} `) ||
        normalizedLine.endsWith(` ${normalizedAlias}`)
      );
    });

    if (match) {
      offer.availability_type = match[0];
      offer.confidence.availability_type = line.confidence;
      return;
    }
  }

  if (offer.service_type === 'set_your_fare') {
    offer.availability_type = 'set_your_fare';
  }
}

export function addWarning(offer: ParsedRideOffer, warning: string): void {
  if (!offer.warnings.includes(warning)) {
    offer.warnings.push(warning);
  }
}

function findMoney(
  lines: ParserLine[],
  isSurge: boolean,
): { value: string; line: ParserLine } | null {
  const pattern = isSurge
    ? /\+\s*\$\s*([0-9]+(?:[.,][0-9]{1,2})?)/i
    : /\$\s*([0-9]+(?:[.,][0-9]{1,2})?)/;

  for (const line of lines) {
    const containsSurge = /\b(?:por inicio|priority pickup|surge)\b/i.test(line.text);
    const containsSurcharge = /\+\s*\$\s*[0-9]/.test(line.text);
    if (!isSurge && (containsSurge || containsSurcharge)) {
      continue;
    }

    const match = line.text.match(pattern);
    if (match?.[1]) {
      return { value: normalizeDecimal(match[1], 2), line };
    }
  }

  return null;
}

function findDistancePairs(lines: ParserLine[]): DistancePair[] {
  const pairs: DistancePair[] = [];
  const pattern = /(\d{1,2})\s*min(?:utos?)?\s*\(?\s*(\d{1,3}(?:[.,]\d{1,3})?)\s*km\s*\)?/gi;

  for (const line of lines) {
    for (const match of line.text.matchAll(pattern)) {
      const index = match.index ?? 0;
      const end = index + match[0].length;
      const inlineAddress = line.text
        .slice(end)
        .trim()
        .replace(/^[-–—|•·,]\s*/, '')
        .replace(/\s+\b(?:viaje|trip)\b.*$/i, '')
        .trim();

      pairs.push({
        durationMinutes: Number.parseInt(match[1], 10),
        distanceKm: normalizeDecimal(match[2], 3),
        line,
        isTrip: /\b(?:viaje|trip)\s*:/i.test(line.text.slice(0, index)),
        inlineAddress: isAddress(inlineAddress) ? inlineAddress : null,
      });
    }
  }

  return pairs;
}

function findRiderRating(
  lines: ParserLine[],
): { rating: string; count: number; line: ParserLine } | null {
  const pattern = /\b([0-4][.,]\d{2})\s*(?:\(\s*(\d{1,5})\s*\)|[·•]?\s+(\d{1,5})\s+viajes\b)/i;

  for (const line of lines) {
    const match = line.text.match(pattern);
    const count = match?.[2] ?? match?.[3];

    if (match?.[1] && count) {
      return {
        rating: normalizeDecimal(match[1], 2),
        count: Number.parseInt(count, 10),
        line,
      };
    }
  }

  return null;
}

function findAddressAfter(
  pair: DistancePair,
  pairs: DistancePair[],
  lines: ParserLine[],
): { value: string; line: ParserLine } | null {
  if (pair.inlineAddress) {
    return { value: pair.inlineAddress, line: pair.line };
  }

  const nextPairIndex = pairs
    .filter((candidate) => candidate !== pair && candidate.line.index > pair.line.index)
    .reduce((lowest, candidate) => Math.min(lowest, candidate.line.index), Number.POSITIVE_INFINITY);

  for (const line of lines) {
    if (line.index <= pair.line.index || line.index >= nextPairIndex) {
      continue;
    }

    if (isAddress(line.text)) {
      return { value: line.text, line };
    }
  }

  return null;
}

function findUberDestinationBefore(
  tripPair: DistancePair,
  pickupPair: DistancePair | null,
  lines: ParserLine[],
): { value: string; line: ParserLine } | null {
  const pickupIndex = pickupPair?.line.index ?? -1;
  const candidates = lines.filter(
    (line) => line.index > pickupIndex && line.index < tripPair.line.index && isAddress(line.text),
  );
  const destination = candidates.at(-1);
  return destination ? { value: destination.text, line: destination } : null;
}

function isAddress(value: string): boolean {
  const normalized = normalizeOcrText(value);
  const startsWithLabel = NON_ADDRESS_LABELS.some(
    (label) => normalized === label || normalized.startsWith(`${label} `),
  );

  if (
    normalized.length < 5 ||
    startsWithLabel ||
    /\$\s*\d/.test(value) ||
    /\d+\s*min\b/i.test(value)
  ) {
    return false;
  }

  return /[a-z]{3}/i.test(value);
}

function normalizeDecimal(value: string, scale: number): string {
  const normalized = value.replace(',', '.');
  const [whole, fraction = ''] = normalized.split('.');
  return `${whole}.${fraction.padEnd(scale, '0').slice(0, scale)}`;
}
