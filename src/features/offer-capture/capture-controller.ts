import * as Crypto from 'expo-crypto';
import { OFFER_CAPTURE_ENABLED } from '@/features/offer-capture/capture-config';
import type { CaptureMode, CaptureState, OfferCapture } from '@/features/offer-capture/types';

export class CaptureStateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CaptureStateError';
  }
}

export class CaptureDisabledError extends Error {
  constructor() {
    super('Offer capture is disabled.');
    this.name = 'CaptureDisabledError';
  }
}

export class CaptureController {
  private currentState: CaptureState = 'idle';

  get state(): CaptureState {
    return this.currentState;
  }

  start(): void {
    this.assertEnabled();

    if (this.currentState !== 'idle' && this.currentState !== 'consent_required') {
      throw new CaptureStateError(`Cannot start offer capture while ${this.currentState}.`);
    }

    this.currentState = 'active';
  }

  pause(): void {
    this.assertState('active', 'pause');
    this.currentState = 'paused';
  }

  resume(): void {
    this.assertEnabled();
    this.assertState('paused', 'resume');
    this.currentState = 'active';
  }

  requireConsent(): void {
    if (this.currentState !== 'active' && this.currentState !== 'paused') {
      throw new CaptureStateError(`Cannot require consent while ${this.currentState}.`);
    }

    this.currentState = 'consent_required';
  }

  stop(): void {
    this.currentState = 'idle';
  }

  createCapture(mode: CaptureMode): OfferCapture {
    this.assertEnabled();

    if (mode === 'auto') {
      this.assertState('active', 'create an automatic capture');
    }

    return {
      client_uuid: Crypto.randomUUID(),
      capture_mode: mode,
      captured_at: new Date().toISOString(),
    };
  }

  private assertEnabled(): void {
    if (!OFFER_CAPTURE_ENABLED) {
      throw new CaptureDisabledError();
    }
  }

  private assertState(expected: CaptureState, action: string): void {
    if (this.currentState !== expected) {
      throw new CaptureStateError(
        `Cannot ${action} offer capture while ${this.currentState}; expected ${expected}.`,
      );
    }
  }
}
