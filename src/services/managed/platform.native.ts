import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { AccountBridge } from './platform';

export const deviceServicesAvailable = Platform.OS === 'ios';

export const accountBridge = deviceServicesAvailable
  ? requireOptionalNativeModule<AccountBridge>('ReparteeAccount')
  : null;
