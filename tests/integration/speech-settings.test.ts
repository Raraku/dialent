import { describe, expect, it } from 'vitest';
import { recognitionReadiness, voiceReadiness } from '@/services/voice/readiness';
import {
  voicePreference,
  voiceRefreshSummary,
  voicesForLanguage,
  type AppleVoice,
} from '@/services/voice/speech-settings';
import type { VoiceCapabilities } from '@/services/voice/contracts';

const capabilities: VoiceCapabilities = {
  locale: 'en-GB',
  localRecognition: true,
  recognizerAvailable: true,
  microphonePermission: 'granted',
  speechPermission: 'granted',
  playbackAvailable: true,
  simulator: false,
  recognitionEngine: 'advanced',
};
describe('Apple speech settings', () => {
  it('prevents capture when the selected Advanced model needs downloading', () => {
    expect(
      recognitionReadiness({
        ...capabilities,
        localRecognition: false,
        recognitionNeedsDownload: true,
      }),
    ).toMatch(/Download.*Recognition settings/);
  });
  it('accepts a ready Advanced engine and still enforces microphone permission', () => {
    expect(voiceReadiness(capabilities)).toBeNull();
    expect(recognitionReadiness({ ...capabilities, microphonePermission: 'denied' })).toMatch(
      /disabled/,
    );
  });
  it('reports unavailable local recognition without claiming English is the only language', () => {
    expect(recognitionReadiness({ ...capabilities, localRecognition: false })).toMatch(
      /selected language/,
    );
  });
  it('includes a downloaded Martha Enhanced from another English accent without mutating inventory', () => {
    const voice = (id: string, quality: AppleVoice['quality'], language = 'en-US'): AppleVoice => ({
      id,
      quality,
      language,
      name: id,
      languageName: language,
    });
    const voices = [
      voice('Standard', 'standard'),
      voice('Premium', 'premium'),
      voice('Martha', 'enhanced', 'en-GB'),
      voice('French', 'premium', 'fr-FR'),
    ];
    expect(voicesForLanguage(voices, 'EN_us').map((item) => item.id)).toEqual([
      'Premium',
      'Martha',
      'Standard',
    ]);
    expect(voices.map((item) => item.id)).toEqual(['Standard', 'Premium', 'Martha', 'French']);
    expect(voicesForLanguage(voices, 'de-DE')).toEqual([]);
    expect(voiceRefreshSummary(voices, 'en-US')).toContain('3 voices are available');
    expect(voiceRefreshSummary(voices, 'en-US')).toContain('including 2 Enhanced or Premium');
    expect(voiceRefreshSummary(voices, 'de-DE')).toMatch(/No voices.*available/);
  });
  it('saves a cross-accent voice and its locale together without changing recognition', () => {
    const martha: AppleVoice = {
      id: 'martha-enhanced',
      name: 'Martha',
      language: 'en-GB',
      languageName: 'English (United Kingdom)',
      quality: 'enhanced',
    };
    const saved = {
      engine: 'standard',
      recognitionLocale: 'en-US',
      voiceLocale: 'en-US',
      voiceIdentifier: '',
      rate: 1,
    };
    expect({ ...saved, ...voicePreference(martha) }).toEqual({
      ...saved,
      voiceLocale: 'en-GB',
      voiceIdentifier: 'martha-enhanced',
    });
  });
});
