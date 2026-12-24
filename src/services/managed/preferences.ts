import { z } from 'zod';
import { deviceServicesAvailable } from './platform';

const keychainService = 'app.repartee.services';
const providerKey = z
  .string()
  .max(512)
  .regex(/^[!-~]*$/);
export const openRouterModelId = z
  .string()
  .max(200)
  .regex(/^[\w.-]+\/[\w.-]+(?::[\w.-]+)?$/);
export const openRouterVoiceId = z
  .string()
  .max(200)
  .regex(/^[ -~]*$/);
export const defaultOpenRouterSTT = 'openai/whisper-large-v3-turbo';
export const defaultOpenRouterTTS = 'hexgrad/kokoro-82m';
const speechProvider = z.enum(['apple', 'managed', 'personal', 'openrouter']);
const preferencesSchema = z.object({
  model: z.string().min(1).max(200).nullable(),
  managedTextSharingAllowed: z.boolean().default(false),
  recognition: speechProvider,
  synthesis: speechProvider,
  sonioxKey: providerKey,
  elevenLabsKey: providerKey,
  elevenLabsVoice: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  openRouterSpeechKey: providerKey.default(''),
  openRouterSTT: openRouterModelId.default(defaultOpenRouterSTT),
  openRouterTTS: openRouterModelId.default(defaultOpenRouterTTS),
  openRouterVoice: openRouterVoiceId.default('af_alloy'),
  openRouterFormat: z.enum(['mp3', 'wav', 'pcm']).default('mp3'),
});

export type ServicePreferences = z.infer<typeof preferencesSchema>;

export const defaultServices = preferencesSchema.parse({
  model: null,
  recognition: 'apple',
  synthesis: 'apple',
  sonioxKey: '',
  elevenLabsKey: '',
  elevenLabsVoice: 'JBFqnCBsd6RMkjVDRZzb',
});

let preferences: ServicePreferences | undefined;

export async function readPrivate(key: string) {
  const store = await import('expo-secure-store');
  return store.getItemAsync(key, { keychainService });
}

export async function writePrivate(key: string, value: string | null) {
  const store = await import('expo-secure-store');
  if (value === null) return store.deleteItemAsync(key, { keychainService });
  return store.setItemAsync(key, value, {
    keychainService,
    keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

const preferencesKey = 'repartee.service-preferences.v1';

export async function readServices(): Promise<ServicePreferences> {
  if (!deviceServicesAvailable) return defaultServices;
  if (preferences) return preferences;
  const raw = await readPrivate(preferencesKey);
  return (preferences ??= raw ? preferencesSchema.parse(JSON.parse(raw)) : defaultServices);
}

export function activeServices() {
  return preferences;
}

export async function saveServices(value: ServicePreferences) {
  const parsed = preferencesSchema.parse(value);
  await writePrivate(preferencesKey, JSON.stringify(parsed));
  preferences = parsed;
}

export async function clearServices() {
  if (deviceServicesAvailable) await writePrivate(preferencesKey, null);
  preferences = defaultServices;
}

export async function disableManagedServices() {
  const current = await readServices();
  await saveServices({
    ...current,
    model: null,
    managedTextSharingAllowed: false,
    recognition: current.recognition === 'managed' ? 'apple' : current.recognition,
    synthesis: current.synthesis === 'managed' ? 'apple' : current.synthesis,
  });
}
