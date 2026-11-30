import { NativeModule, registerWebModule } from 'expo';
import type { ExpoOfferOcrModuleEvents, ExpoOfferOcrResult } from './ExpoOfferOcr.types';

class ExpoOfferOcrModule extends NativeModule<ExpoOfferOcrModuleEvents> {
  async recognize(_frameUri: string): Promise<ExpoOfferOcrResult> {
    throw new Error('On-device offer text recognition is only available on iOS and Android.');
  }
}

export default registerWebModule(ExpoOfferOcrModule, 'ExpoOfferOcr');
