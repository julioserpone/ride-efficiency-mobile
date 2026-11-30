import { NativeModule, requireNativeModule } from 'expo';

import { ExpoOfferMediaProjectorModuleEvents } from './ExpoOfferMediaProjector.types';

declare class ExpoOfferMediaProjectorModule extends NativeModule<ExpoOfferMediaProjectorModuleEvents> {}

interface ExpoOfferMediaProjectorNativeModule extends ExpoOfferMediaProjectorModule {
  startCapture(): Promise<boolean>;
  stopCapture(): Promise<void>;
  deleteFrame(uri: string): Promise<void>;
}

export default requireNativeModule<ExpoOfferMediaProjectorNativeModule>('ExpoOfferMediaProjector');
