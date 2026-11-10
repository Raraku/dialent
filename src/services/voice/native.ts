import { requireOptionalNativeModule, type NativeModule } from 'expo';
import { Platform } from 'react-native';
import type { VoiceBridge, VoiceEvent } from './contracts';

export const voiceBridge: VoiceBridge | null =
  Platform.OS === 'ios'
    ? requireOptionalNativeModule<
        NativeModule<{ onVoiceEvent: (event: VoiceEvent) => void }> & VoiceBridge
      >('ReparteeVoice')
    : null;
