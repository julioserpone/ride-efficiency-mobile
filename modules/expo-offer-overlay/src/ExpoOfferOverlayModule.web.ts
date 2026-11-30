import { NativeModule, registerWebModule } from 'expo';

import type {
  CaptureOverlayState,
  ExpoOfferOverlayModuleEvents,
} from './ExpoOfferOverlay.types';

class ExpoOfferOverlayModule extends NativeModule<ExpoOfferOverlayModuleEvents> {
  async getPermissionStatus(): Promise<boolean> {
    throw new Error('Floating offer controls are only available on Android.');
  }

  async requestPermission(): Promise<void> {
    throw new Error('Floating offer controls are only available on Android.');
  }

  async showOverlay(): Promise<void> {
    throw new Error('Floating offer controls are only available on Android.');
  }

  async hideOverlay(): Promise<void> {
    throw new Error('Floating offer controls are only available on Android.');
  }

  async setCaptureState(_state: CaptureOverlayState): Promise<void> {
    throw new Error('Floating offer controls are only available on Android.');
  }
}

export default registerWebModule(ExpoOfferOverlayModule, 'ExpoOfferOverlay');
