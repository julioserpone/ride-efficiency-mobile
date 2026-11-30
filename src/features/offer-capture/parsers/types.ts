import type { RideOfferCatalogResponse } from '@/lib/types';
import type { ExpoOfferOcrResult, OcrLine } from '../../../../modules/expo-offer-ocr/src/ExpoOfferOcr.types';

export type OfferPlatform = 'uber' | 'didi' | 'indrive' | 'custom';

export type OfferAvailability =
  | 'exclusive'
  | 'priority'
  | 'available_trip'
  | 'set_your_fare'
  | 'metered'
  | 'unknown';

export type OfferConfidenceField =
  | 'offered_fare'
  | 'surge_amount'
  | 'service_type'
  | 'availability_type'
  | 'estimated_pickup_duration_minutes'
  | 'pickup_distance_km'
  | 'estimated_duration_minutes'
  | 'estimated_distance_km'
  | 'pickup_address'
  | 'destination_address'
  | 'rider_rating'
  | 'rider_trip_count'
  | 'rider_verified'
  | 'payment_method';

export type ParsedRideOffer = {
  platform: OfferPlatform;
  service_type: string | null;
  service_type_raw: string | null;
  availability_type: OfferAvailability;
  currency_code: string;
  offered_fare: string;
  surge_amount: string;
  tip_amount: string;
  toll_amount: string;
  estimated_pickup_duration_minutes: number | null;
  pickup_distance_km: string | null;
  estimated_duration_minutes: number | null;
  estimated_distance_km: string | null;
  pickup_address: string | null;
  destination_address: string | null;
  rider_rating: string | null;
  rider_trip_count: number | null;
  rider_verified: boolean | null;
  payment_method: 'cash' | null;
  confidence: Partial<Record<OfferConfidenceField, number>>;
  warnings: string[];
  status: 'parsed' | 'review_required' | 'rejected';
  error_code: 'missing_fare' | 'platform_unrecognized' | 'not_an_offer' | null;
  engine: ExpoOfferOcrResult['engine'];
};

export type OfferParserOptions = {
  platformHint?: OfferPlatform;
  currencyCode?: string;
  serviceCatalog?: RideOfferCatalogResponse;
};

export type ParserLine = OcrLine & { index: number };

export type DistancePair = {
  durationMinutes: number;
  distanceKm: string;
  line: ParserLine;
  isTrip: boolean;
  inlineAddress: string | null;
};
