import type { PlaybackEngine, VoiceBridge, VoiceEvent } from './contracts';

export type RecognitionEngine = 'automatic' | 'advanced' | 'standard';
export type SpeechPreferences = {
  engine: RecognitionEngine;
  recognitionLocale: string;
  voiceLocale: string;
  voiceIdentifier: string;
  rate: number;
  playbackEngine?: PlaybackEngine;
};
export type AppleVoice = {
  id: string;
  name: string;
  language: string;
  languageName: string;
  quality: 'standard' | 'enhanced' | 'premium';
};
export type SpeechOptions = {
  preferences: SpeechPreferences;
  recognition: {
    advancedAvailable: boolean;
    advancedSupported: boolean;
    advancedInstalled: boolean;
    standardSupported: boolean;
    standardAvailable: boolean;
    effectiveEngine: 'advanced' | 'standard' | 'unavailable';
  };
  recognitionLocales: { id: string; name: string }[];
  voices: AppleVoice[];
  selectedVoiceIdentifier: string;
  phononAvailable?: boolean;
  downloading: boolean;
  downloadProgress: number;
};
export interface SpeechSettingsBridge extends VoiceBridge {
  addListener(name: 'onVoiceEvent', listener: (event: VoiceEvent) => void): { remove(): void };
  addListener(name: 'onSpeechVoicesChanged', listener: () => void): { remove(): void };
  speechOptions(): Promise<SpeechOptions>;
  setSpeechPreferences(
    engine: RecognitionEngine,
    recognitionLocale: string,
    voiceLocale: string,
    voiceIdentifier: string,
    rate: number,
  ): Promise<void>;
  setPlaybackEngine?(engine: PlaybackEngine, operationId: string): Promise<void>;
  installRecognitionModel(): Promise<void>;
  cancelRecognitionDownload(): Promise<void>;
  resetSpeechPreferences(): Promise<void>;
}

export const voicePreviewText =
  'Let’s explore one idea together. We can take our time, work through an example, and keep the conversation going.';

const qualityRank = { premium: 3, enhanced: 2, standard: 1 };
function languageCode(locale: string) {
  return locale.replaceAll('_', '-').toLowerCase().split('-')[0];
}

export function voicesForLanguage(voices: readonly AppleVoice[], locale: string) {
  return voices
    .filter((voice) => languageCode(voice.language) === languageCode(locale))
    .sort(
      (a, b) =>
        qualityRank[b.quality] - qualityRank[a.quality] ||
        a.name.localeCompare(b.name) ||
        a.language.localeCompare(b.language),
    );
}

export function voicePreference(
  voice: AppleVoice,
): Pick<SpeechPreferences, 'voiceIdentifier' | 'voiceLocale'> {
  return { voiceIdentifier: voice.id, voiceLocale: voice.language };
}

export function voiceRefreshSummary(voices: readonly AppleVoice[], locale: string) {
  const matching = voicesForLanguage(voices, locale);
  if (!matching.length)
    return 'No voices for this language are available to Dialent. Choose another language or download a voice in iPhone Settings.';
  const improved = matching.filter((voice) => voice.quality !== 'standard').length;
  return `Voice list updated. ${matching.length} ${matching.length === 1 ? 'voice is' : 'voices are'} available for this language, including ${improved} Enhanced or Premium. All accents are included.`;
}
