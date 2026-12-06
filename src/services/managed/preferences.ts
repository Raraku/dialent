import { z } from 'zod';
import { deviceServicesAvailable } from './platform';

const keychainService = 'app.repartee.services';
const providerKey = z
  .string()
  .max(512)
  .regex(/^[!-~]*$/);
const preferencesSchema = z.object({
  model: z.string().min(1).max(200).nullable(),
  recognition: z.enum(['apple', 'managed', 'personal']),
  synthesis: z.enum(['apple', 'managed', 'personal']),
  sonioxKey: providerKey,
  elevenLabsKey: providerKey,
  elevenLabsVoice: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
});

export type ServicePreferences = z.infer<typeof preferencesSchema>;

export const defaultServices: ServicePreferences = {
  model: null,
  recognition: 'apple',
  synthesis: 'apple',
  sonioxKey: '',
  elevenLabsKey: '',
  elevenLabsVoice: 'JBFqnCBsd6RMkjVDRZzb',
};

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
  await writePrivate(preferencesKey, null);
  preferences = defaultServices;
}
