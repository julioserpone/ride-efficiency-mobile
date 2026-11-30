export type CaptureMode = 'auto' | 'manual';

export type CaptureState = 'idle' | 'active' | 'paused' | 'consent_required';

export type OfferCapture = {
  /** Reuse this value unchanged when retrying the same capture. */
  client_uuid: string;
  capture_mode: CaptureMode;
  captured_at: string;
};
