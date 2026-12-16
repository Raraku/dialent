import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export const deviceServicesAvailable = Platform.OS === 'ios';

export const accountBridge = deviceServicesAvailable
  ? requireOptionalNativeModule<{
      signIn(nonce: string): Promise<string | null>;
      confirmAccountDeletion?(
        nonce: string,
      ): Promise<{ identityToken: string; authorizationCode: string } | null>;
      newRequestID(): string;
    }>('ReparteeAccount')
  : null;
