import { NativeModule, requireNativeModule } from 'expo';

import type {
  CaptureOverlayState,
  ExpoOfferOverlayModuleEvents,
} from './ExpoOfferOverlay.types';

declare class ExpoOfferOverlayModule extends NativeModule<ExpoOfferOverlayModuleEvents> {}

interface ExpoOfferOverlayNativeModule extends ExpoOfferOverlayModule {
  getPermissionStatus(): Promise<boolean>;
  requestPermission(): Promise<void>;
  showOverlay(): Promise<void>;
  hideOverlay(): Promise<void>;
  setCaptureState(state: CaptureOverlayState): Promise<void>;
}

export default requireNativeModule<ExpoOfferOverlayNativeModule>('ExpoOfferOverlay');
