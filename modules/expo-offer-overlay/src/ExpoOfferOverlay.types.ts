export type CaptureOverlayAction =
  | 'toggleCapture'
  | 'manualCapture'
  | 'openVerdict'
  | 'hideOverlay';

export type ExpoOfferOverlayModuleEvents = {
  overlayAction: (event: { action: CaptureOverlayAction }) => void;
};

export type CaptureOverlayState = 'idle' | 'active' | 'paused' | 'consent_required';
