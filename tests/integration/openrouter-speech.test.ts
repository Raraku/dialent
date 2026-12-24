import { afterEach, expect, it, vi } from 'vitest';
import { loadOpenRouterSpeechModels } from '@/services/voice/openrouter-catalog';
import { defaultServices, readServices, saveServices } from '@/services/managed/preferences';
import { configuredVoice } from '@/services/voice/configured';

const stored = vi.hoisted(() => ({ value: '' }));
const native = vi.hoisted(() => ({
  addListener: vi.fn(),
  startCloudCapture: vi.fn(),
  startCloudConversationAudio: vi.fn(),
  requestMicrophone: vi.fn(),
  playCloudSpeech: vi.fn(),
  startOpenRouterCapture: vi.fn(),
  playOpenRouterSpeech: vi.fn(),
}));
vi.mock('@/services/managed/platform', () => ({ deviceServicesAvailable: true }));
vi.mock('@/services/voice/native', () => ({ voiceBridge: native }));
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: vi.fn(async () => stored.value),
  setItemAsync: vi.fn(async (_key: string, value: string) => {
    stored.value = value;
  }),
}));

afterEach(() => vi.unstubAllGlobals());

it('loads the speech catalogs and chooses playable formats for different voice models', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({ data: [{ id: 'test/recognition', name: 'Test Recognition' }] }),
      ),
    );
  fetcher.mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        data: [
          ['hexgrad/kokoro-82m', 'Kokoro', ['pcm', 'mp3'], ['af_alloy']],
          ['google/test-tts', 'Gemini', ['pcm', 'wav'], ['Zephyr']],
          ['heygen/test-tts', 'HeyGen', ['pcm'], ['nadine']],
        ].map(([id, name, formats, voices]) => ({
          id,
          name,
          output_modalities: [
            {
              type: 'speech',
              supported_parameters: {
                response_format: { values: formats },
                voice: { values: voices },
              },
            },
          ],
        })),
      }),
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  const { signal } = new AbortController();
  const recognition = await loadOpenRouterSpeechModels(true, signal);
  const synthesis = await loadOpenRouterSpeechModels(false, signal);
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    'https://openrouter.ai/api/v1/audio/transcriptions/models',
    'https://openrouter.ai/api/v1/audio/speech/models',
  ]);
  expect(recognition.map(({ id }) => id)).toEqual(['test/recognition']);
  expect(synthesis.map(({ format, voices }) => [format, voices])).toEqual([
    ['wav', ['Zephyr']],
    ['pcm', ['nadine']],
    ['mp3', ['af_alloy']],
  ]);
});

it('opens pre-OpenRouter settings and preserves personal provider keys when selecting OpenRouter', async () => {
  stored.value = JSON.stringify({
    model: 'test/saved-model',
    recognition: 'personal',
    synthesis: 'personal',
    sonioxKey: 'saved-soniox',
    elevenLabsKey: 'saved-eleven',
    elevenLabsVoice: 'voice-id',
  });
  const previous = await readServices();
  expect(previous).toMatchObject({
    model: 'test/saved-model',
    managedTextSharingAllowed: false,
    recognition: 'personal',
    synthesis: 'personal',
    openRouterSpeechKey: '',
    openRouterSTT: 'openai/whisper-large-v3-turbo',
    openRouterTTS: 'hexgrad/kokoro-82m',
  });
  await saveServices({
    ...previous,
    recognition: 'openrouter',
    openRouterSpeechKey: 'speech-key',
    openRouterSTT: 'test/recognition',
  });
  expect(JSON.parse(stored.value)).toMatchObject({
    recognition: 'openrouter',
    openRouterSpeechKey: 'speech-key',
    openRouterSTT: 'test/recognition',
    synthesis: 'personal',
    sonioxKey: 'saved-soniox',
    elevenLabsKey: 'saved-eleven',
  });
});

it('uses the selected OpenRouter models for dictation and Practice with one key', async () => {
  await saveServices({
    ...defaultServices,
    recognition: 'openrouter',
    synthesis: 'openrouter',
    openRouterSpeechKey: 'speech-key',
    openRouterSTT: 'test/recognition',
    openRouterTTS: 'google/test-tts',
    openRouterVoice: 'Zephyr',
    openRouterFormat: 'wav',
  });
  await configuredVoice!.startCapture('draft');
  await configuredVoice!.startConversationCapture!('new-turn', 'practice');
  await configuredVoice!.play('reply', 'Hello', 'practice');
  expect(native.startOpenRouterCapture.mock.calls).toEqual([
    ['draft', false, null, 'speech-key', 'test/recognition'],
    ['new-turn', true, 'practice', 'speech-key', 'test/recognition'],
  ]);
  expect(native.playOpenRouterSpeech).toHaveBeenCalledWith(
    'reply',
    'Hello',
    'practice',
    'speech-key',
    'google/test-tts',
    'Zephyr',
    'wav',
  );
  expect(native.startCloudCapture).not.toHaveBeenCalled();
  expect(native.playCloudSpeech).not.toHaveBeenCalled();
});
