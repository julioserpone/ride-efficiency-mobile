import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseDidiOffer,
  parseInDriveOffer,
  parseOfferRecognition,
  parseUberOffer,
} from './index.ts';

function recognition(lines, engine = 'vision') {
  const ocrLines = lines.map((text, index) => ({
    text,
    confidence: 0.94,
    bounds: { left: 0.08, top: index * 0.08, width: 0.8, height: 0.04 },
  }));
  return { text: lines.join('\n'), lines: ocrLines, engine };
}

test('parses Uber fare, surge, pickup and trip distances without swapping them', () => {
  const result = parseUberOffer(
    recognition([
      'UberX Priority',
      'Exclusivo',
      '$ 10.50',
      '+$1.25 por inicio',
      '7 min (1.2 km) 12 King St, Downtown',
      '88 Market Street, Midtown',
      'Viaje: 18 min (6.4 km)',
      '4.95 (120)',
    ]),
  );

  assert.equal(result.platform, 'uber');
  assert.equal(result.service_type, 'uberx_priority');
  assert.equal(result.availability_type, 'exclusive');
  assert.equal(result.offered_fare, '10.50');
  assert.equal(result.surge_amount, '1.25');
  assert.equal(result.estimated_pickup_duration_minutes, 7);
  assert.equal(result.pickup_distance_km, '1.200');
  assert.equal(result.estimated_duration_minutes, 18);
  assert.equal(result.estimated_distance_km, '6.400');
  assert.equal(result.pickup_address, '12 King St, Downtown');
  assert.equal(result.destination_address, '88 Market Street, Midtown');
  assert.equal(result.rider_rating, '4.95');
  assert.equal(result.rider_trip_count, 120);
  assert.equal(result.status, 'parsed');
});

test('parses DiDi decimal commas, rider details and payment metadata', () => {
  const result = parseDidiOffer(
    recognition(
      [
        'DiDi',
        'Express Nuevo',
        'Viaje disponible',
        '$ 8,50',
        'Pago en efectivo',
        'Identidad digital verificada',
        '4,90 (35)',
        '7min (3,2km) - Calle 10, Zona Centro',
        'Viaje: 16min (5,4km)',
        'Av. Reforma 100, Centro',
      ],
      'ml_kit_text_v2',
    ),
  );

  assert.equal(result.platform, 'didi');
  assert.equal(result.service_type, 'express');
  assert.equal(result.availability_type, 'available_trip');
  assert.equal(result.offered_fare, '8.50');
  assert.equal(result.payment_method, 'cash');
  assert.equal(result.rider_verified, true);
  assert.equal(result.rider_rating, '4.90');
  assert.equal(result.rider_trip_count, 35);
  assert.equal(result.pickup_distance_km, '3.200');
  assert.equal(result.estimated_distance_km, '5.400');
  assert.equal(result.pickup_address, 'Calle 10, Zona Centro');
  assert.equal(result.destination_address, 'Av. Reforma 100, Centro');
  assert.deepEqual(result.warnings, []);
});

test('parses inDrive using catalog service aliases without inventing availability', () => {
  const result = parseInDriveOffer(
    recognition(['inDrive', 'City', '$ 14', '6 min (2,1 km)']),
    {
      serviceCatalog: {
        catalog: {
          indrive: {
            aliases: ['in drive'],
            service_types: { city: { label: 'inDrive City', aliases: ['City'] } },
          },
        },
      },
    },
  );

  assert.equal(result.platform, 'indrive');
  assert.equal(result.service_type, 'city');
  assert.equal(result.availability_type, 'unknown');
  assert.equal(result.offered_fare, '14.00');
  assert.equal(result.pickup_distance_km, '2.100');
  assert.equal(result.estimated_distance_km, null);
  assert.ok(result.warnings.includes('distance_ambiguous'));
});

test('treats a single explicitly labeled Viaje distance as trip distance', () => {
  const result = parseUberOffer(
    recognition(['UberX', '$ 5.25', 'Viaje: 12 min (4.8 km)']),
  );

  assert.equal(result.estimated_duration_minutes, 12);
  assert.equal(result.estimated_distance_km, '4.800');
  assert.equal(result.pickup_distance_km, null);
  assert.ok(!result.warnings.includes('distance_ambiguous'));
});

test('maps DiDi Set your fare to the canonical service type', () => {
  const result = parseDidiOffer(
    recognition(['DiDi', 'Set your fare', '$ 5.25']),
  );

  assert.equal(result.service_type, 'set_your_fare');
  assert.equal(result.availability_type, 'set_your_fare');
});

test('marks non-offer DiDi list screens as rejected', () => {
  const result = parseOfferRecognition(
    recognition(['DiDi', 'Centro de viajes', 'No hay más solicitudes']),
  );

  assert.equal(result.status, 'rejected');
  assert.equal(result.error_code, 'not_an_offer');
  assert.ok(result.warnings.includes('not_an_offer'));
});

test('keeps unknown platforms honest and requires review when fare is absent', () => {
  const result = parseOfferRecognition(recognition(['Premium', 'Viaje disponible']));

  assert.equal(result.platform, 'custom');
  assert.equal(result.service_type, null);
  assert.equal(result.status, 'review_required');
  assert.equal(result.error_code, 'missing_fare');
  assert.ok(result.warnings.includes('platform_unrecognized'));
  assert.ok(result.warnings.includes('missing_fare'));
});

test('requires review for an unknown platform even when a fare was read', () => {
  const result = parseOfferRecognition(recognition(['Premium', '$ 5.25']));

  assert.equal(result.status, 'review_required');
  assert.equal(result.error_code, 'platform_unrecognized');
  assert.equal(result.offered_fare, '5.25');
});

test('rejects invalid OCR confidence instead of returning an invalid extraction', () => {
  const input = recognition(['UberX', '$ 8.00']);
  input.lines[0].confidence = 1.1;

  assert.throws(() => parseUberOffer(input), /confidence must be between 0 and 1/);
});
