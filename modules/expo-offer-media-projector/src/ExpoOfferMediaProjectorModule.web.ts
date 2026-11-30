import { NativeModule, registerWebModule } from 'expo';

import type { ExpoOfferMediaProjectorModuleEvents } from './ExpoOfferMediaProjector.types';

// ExpoOfferMediaProjectorModule is not available on the web platform.
class ExpoOfferMediaProjectorModule extends NativeModule<ExpoOfferMediaProjectorModuleEvents> {
  async startCapture(): Promise<boolean> {
    throw new Error('Screen capture is only available on Android.');
  }

  async stopCapture(): Promise<void> {
    throw new Error('Screen capture is only available on Android.');
  }

  async deleteFrame(_uri: string): Promise<void> {
    throw new Error('Screen capture is only available on Android.');
  }
}

export default registerWebModule(ExpoOfferMediaProjectorModule, 'ExpoOfferMediaProjector');
