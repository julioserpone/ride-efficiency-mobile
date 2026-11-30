import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateFramePixels } from './frame-gate-logic.ts';

const dimensions = { width: 80, height: 200 };

function createFrame({ top, bottom, color, stripeOffset = 0 }) {
  const rgba = new Uint8Array(dimensions.width * dimensions.height * 4);

  for (let y = 0; y < dimensions.height; y++) {
    for (let x = 0; x < dimensions.width; x++) {
      const offset = (y * dimensions.width + x) * 4;
      const insidePanel = y >= top && y < bottom;
      const isStripe = insidePanel && (x + stripeOffset) % 24 < 5;
      const value = insidePanel ? (isStripe ? color.stripe : color.panel) : 180;
      rgba[offset] = value;
      rgba[offset + 1] = value;
      rgba[offset + 2] = value;
      rgba[offset + 3] = 255;
    }
  }

  return rgba;
}

test('processes a lower light offer panel and skips its unchanged frame', () => {
  const pixels = createFrame({
    top: 120,
    bottom: 160,
    color: { panel: 255, stripe: 20 },
  });
  const first = evaluateFramePixels(pixels, dimensions, dimensions, null);

  assert.equal(first.shouldProcess, true);
  assert.equal(first.reason, 'changed');
  assert.match(first.hash, /^[\da-f]{16}$/);

  const duplicate = evaluateFramePixels(pixels, dimensions, dimensions, first.hash);
  assert.equal(duplicate.shouldProcess, false);
  assert.equal(duplicate.reason, 'duplicate');
  assert.equal(duplicate.hammingDistance, 0);
});

test('detects a dark offer panel and processes a materially changed frame', () => {
  const firstPixels = createFrame({
    top: 120,
    bottom: 160,
    color: { panel: 20, stripe: 255 },
  });
  const first = evaluateFramePixels(firstPixels, dimensions, dimensions, null);

  assert.equal(first.shouldProcess, true);

  const changedPixels = createFrame({
    top: 120,
    bottom: 160,
    color: { panel: 20, stripe: 255 },
    stripeOffset: 12,
  });
  const changed = evaluateFramePixels(changedPixels, dimensions, dimensions, first.hash);

  assert.equal(changed.shouldProcess, true);
  assert.equal(changed.reason, 'changed');
  assert.ok(changed.hammingDistance > 8);
});

test('rejects a bright list whose panel occupies most of the lower screen', () => {
  const pixels = createFrame({
    top: 95,
    bottom: 200,
    color: { panel: 255, stripe: 255 },
  });
  const result = evaluateFramePixels(pixels, dimensions, dimensions, null);

  assert.equal(result.shouldProcess, false);
  assert.equal(result.reason, 'panel_not_detected');
});
