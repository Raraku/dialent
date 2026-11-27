import { requireOptionalNativeModule, type NativeModule } from 'expo';
import { Platform } from 'react-native';
import type { VoiceBridge, VoiceEvent } from './contracts';
import type { SpeechSettingsBridge } from './speech-settings';

export const voiceBridge: VoiceBridge | null =
  Platform.OS === 'ios'
    ? requireOptionalNativeModule<
        NativeModule<{ onVoiceEvent: (event: VoiceEvent) => void }> & VoiceBridge
      >('ReparteeVoice')
    : null;

const extendedBridge = voiceBridge as SpeechSettingsBridge | null;
export const speechSettingsBridge: SpeechSettingsBridge | null =
  typeof extendedBridge?.speechOptions === 'function' ? extendedBridge : null;
