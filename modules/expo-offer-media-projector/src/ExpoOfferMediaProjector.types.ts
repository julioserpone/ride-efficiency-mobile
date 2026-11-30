export type ExpoOfferMediaProjectorModuleEvents = {
  frameAvailable: (event: FrameAvailableEvent) => void;
  captureStopped: (event: CaptureStoppedEvent) => void;
  captureError: (event: CaptureErrorEvent) => void;
};

export type FrameAvailableEvent = {
  uri: string;
  width: number;
  height: number;
  capturedAt: number;
};

export type CaptureStoppedEvent = {
  reason: 'stopped' | 'consent_required' | 'error';
};

export type CaptureErrorEvent = {
  code: string;
  message: string;
};
