import { getManagedBaseURL, readSession } from '@/services/managed/client';
import { readServices, type ServicePreferences } from '@/services/managed/preferences';
import type { VoiceBridge, VoiceCapabilities } from './contracts';
import { voiceBridge } from './native';

type CloudSource = 'managed' | 'personal';
type CloudBridge = VoiceBridge & {
  requestMicrophone(): Promise<VoiceCapabilities>;
  startCloudConversationAudio(id: string, muted: boolean, duration: number): Promise<void>;
  startCloudCapture(
    id: string,
    automatic: boolean,
    conversation: string | null,
    mode: CloudSource,
    baseURL: string,
    credential: string,
  ): Promise<void>;
  playCloudSpeech(
    id: string,
    text: string,
    conversation: string | null,
    mode: CloudSource,
    baseURL: string,
    credential: string,
    voice: string,
  ): Promise<void>;
  startOpenRouterCapture(
    id: string,
    automatic: boolean,
    conversation: string | null,
    apiKey: string,
    model: string,
  ): Promise<void>;
  playOpenRouterSpeech(
    id: string,
    text: string,
    conversation: string | null,
    apiKey: string,
    model: string,
    voice: string,
    format: string,
  ): Promise<void>;
};

function configure(voice: VoiceBridge): VoiceBridge {
  const cloud = voice as Partial<CloudBridge>;
  const cloudAvailable =
    typeof cloud.startCloudCapture === 'function' &&
    typeof cloud.requestMicrophone === 'function' &&
    typeof cloud.playCloudSpeech === 'function' &&
    typeof cloud.startCloudConversationAudio === 'function';

  function oldBuild() {
    return new Error('Install a current Dialent build to use cloud speech.');
  }

  async function credential(settings: ServicePreferences, feature: 'recognition' | 'synthesis') {
    if (!cloudAvailable) throw oldBuild();
    if (settings[feature] === 'openrouter') {
      const method =
        feature === 'recognition' ? cloud.startOpenRouterCapture : cloud.playOpenRouterSpeech;
      if (typeof method !== 'function') throw oldBuild();
      if (!settings.openRouterSpeechKey) {
        throw new Error('Add your OpenRouter key in the speech provider settings.');
      }
      return { token: settings.openRouterSpeechKey, baseURL: '' };
    }
    if (settings[feature] === 'managed') {
      const [session, baseURL] = await Promise.all([readSession(), getManagedBaseURL()]);
      if (!baseURL || !session)
        throw new Error(
          'Open Credits & providers in Settings to use guest or linked credits for cloud speech.',
        );
      return { token: session.token, baseURL };
    }
    const key = feature === 'recognition' ? settings.sonioxKey : settings.elevenLabsKey;
    if (!key) {
      const setting = feature === 'recognition' ? 'Recognition' : 'Voice';
      const vendor = feature === 'recognition' ? 'Soniox' : 'ElevenLabs';
      throw new Error(`Add your ${vendor} key under Settings → ${setting}.`);
    }
    return { token: key, baseURL: '' };
  }

  async function readiness(capabilities: VoiceCapabilities, settings: ServicePreferences) {
    let recognitionIssue: string | undefined;
    let playbackIssue: string | undefined;
    if (settings.recognition !== 'apple') {
      try {
        await credential(settings, 'recognition');
      } catch (error) {
        recognitionIssue = (error as Error).message;
      }
    }
    if (settings.synthesis !== 'apple') {
      try {
        await credential(settings, 'synthesis');
      } catch (error) {
        playbackIssue = (error as Error).message;
      }
    }
    return {
      ...capabilities,
      recognitionSource: settings.recognition === 'apple' ? 'apple' : 'cloud',
      ...(recognitionIssue ? { recognitionIssue } : {}),
      ...(playbackIssue ? { playbackIssue } : {}),
      playbackAvailable:
        settings.synthesis === 'apple' ? capabilities.playbackAvailable : !playbackIssue,
    } satisfies VoiceCapabilities;
  }

  const pending = new Map<string, object>();
  async function withOperation(
    id: string,
    start: (settings: ServicePreferences, isCurrent: () => boolean) => Promise<void>,
  ) {
    const operation = {};
    pending.set(id, operation);
    try {
      const settings = await readServices();
      if (pending.get(id) === operation) await start(settings, () => pending.get(id) === operation);
    } finally {
      if (pending.get(id) === operation) pending.delete(id);
    }
  }

  function capture(id: string, automatic: boolean, conversation?: string) {
    return withOperation(id, async (settings, isCurrent) => {
      const source = settings.recognition;
      if (source === 'apple') {
        if (automatic && voice.startConversationCapture)
          await voice.startConversationCapture(id, conversation);
        else await voice.startCapture(id);
        return;
      }
      const { token, baseURL } = await credential(settings, 'recognition');
      if (!isCurrent()) return;
      if (source === 'openrouter') {
        return cloud.startOpenRouterCapture!(
          id,
          automatic,
          conversation ?? null,
          token,
          settings.openRouterSTT,
        );
      }
      return cloud.startCloudCapture!(id, automatic, conversation ?? null, source, baseURL, token);
    });
  }

  return {
    async capabilities() {
      const [capabilities, settings] = await Promise.all([voice.capabilities(), readServices()]);
      return readiness(capabilities, settings);
    },
    async requestPermissions() {
      const settings = await readServices();
      if (settings.recognition !== 'apple' && !cloudAvailable) throw oldBuild();
      const capabilities =
        settings.recognition === 'apple'
          ? await voice.requestPermissions()
          : await cloud.requestMicrophone!();
      return readiness(capabilities, settings);
    },
    ...(voice.startConversationAudio
      ? {
          async startConversationAudio(id: string, muted: boolean, duration: number) {
            const settings = await readServices();
            if (settings.recognition === 'apple')
              return voice.startConversationAudio!(id, muted, duration);
            await credential(settings, 'recognition');
            await cloud.startCloudConversationAudio!(id, muted, duration);
          },
        }
      : {}),
    ...(voice.stopConversationAudio
      ? { stopConversationAudio: voice.stopConversationAudio.bind(voice) }
      : {}),
    ...(voice.setConversationMuted
      ? { setConversationMuted: voice.setConversationMuted.bind(voice) }
      : {}),
    startCapture: (id) => capture(id, false),
    startConversationCapture: (id, conversation) => capture(id, true, conversation),
    finishCapture: (id) => voice.finishCapture(id),
    play: (id, text, conversation) =>
      withOperation(id, async (settings, isCurrent) => {
        const source = settings.synthesis;
        if (source === 'apple') return voice.play(id, text, conversation);
        const { token, baseURL } = await credential(settings, 'synthesis');
        if (!isCurrent()) return;
        if (source === 'openrouter') {
          return cloud.playOpenRouterSpeech!(
            id,
            text,
            conversation ?? null,
            token,
            settings.openRouterTTS,
            settings.openRouterVoice,
            settings.openRouterFormat,
          );
        }
        return cloud.playCloudSpeech!(
          id,
          text,
          conversation ?? null,
          source,
          baseURL,
          token,
          settings.elevenLabsVoice,
        );
      }),
    stop(id) {
      pending.delete(id);
      return voice.stop(id);
    },
    addListener: voice.addListener.bind(voice),
  };
}

export const configuredVoice = voiceBridge && configure(voiceBridge);
