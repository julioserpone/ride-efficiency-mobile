import { NativeModule, requireNativeModule } from 'expo';
import type { ExpoOfferOcrModuleEvents, ExpoOfferOcrResult } from './ExpoOfferOcr.types';

declare class ExpoOfferOcrModule extends NativeModule<ExpoOfferOcrModuleEvents> {
  recognize(frameUri: string): Promise<ExpoOfferOcrResult>;
}

export default requireNativeModule<ExpoOfferOcrModule>('ExpoOfferOcr');
