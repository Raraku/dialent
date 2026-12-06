import { z } from 'zod';
import { openRouterBaseUrl } from '@/services/inference/openrouter-web';
import { openRouterModelId } from '@/services/managed/preferences';

type SpeechFormat = 'mp3' | 'wav' | 'pcm';
const options = z.object({ values: z.array(z.string()).optional() }).optional();
const modelSchema = z.object({
  id: openRouterModelId,
  name: z.string(),
  output_modalities: z
    .array(
      z.object({
        type: z.string(),
        supported_parameters: z.object({ response_format: options, voice: options }).optional(),
      }),
    )
    .optional(),
});

export type OpenRouterSpeechModel = {
  id: string;
  name: string;
  voices: string[];
  format: SpeechFormat;
};

export function openRouterPlaybackFormat(
  id: string,
  supported?: string[],
): SpeechFormat | undefined {
  if (!supported?.length) {
    if (id.startsWith('google/')) return 'wav';
    if (id.startsWith('heygen/')) return 'pcm';
    return 'mp3';
  }
  if (supported.includes('mp3')) return 'mp3';
  if (supported.includes('wav')) return 'wav';
  if (supported.includes('pcm') && /^(heygen|google)\//.test(id)) return 'pcm';
}

export async function loadOpenRouterSpeechModels(recognition: boolean, signal: AbortSignal) {
  const endpoint = recognition ? 'transcriptions' : 'speech';
  const response = await fetch(`${openRouterBaseUrl}/audio/${endpoint}/models`, { signal });
  if (!response.ok) throw new Error('Could not load OpenRouter’s model catalog.');
  const { data } = z.object({ data: z.array(z.unknown()) }).parse(await response.json());
  const models: OpenRouterSpeechModel[] = [];
  for (const entry of data) {
    const result = modelSchema.safeParse(entry);
    if (!result.success) continue;
    const { id, name, output_modalities } = result.data;
    const speech = output_modalities?.find(({ type }) => type === 'speech')?.supported_parameters;
    const format = openRouterPlaybackFormat(id, speech?.response_format?.values);
    if (!format) continue;
    models.push({ id, name, voices: speech?.voice?.values ?? [], format });
  }
  return models.sort((a, b) => a.name.localeCompare(b.name));
}
