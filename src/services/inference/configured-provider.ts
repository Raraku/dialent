import type { Result } from '@/domain/contracts';
import { savedConnection } from './connection-keychain';
import {
  createOpenAICompatibleProvider,
  modelErrorMessage,
  ProviderFailure,
  validateConnection,
  type FetchTransport,
} from './openai-compatible';

export type EndpointIdentity = { destination: string; modelId: string };

const sharingRequired = {
  ok: false,
  error: { code: 'text_sharing_required', message: modelErrorMessage('text_sharing_required') },
} as const satisfies Result<never>;

export async function getEndpointIdentity(): Promise<Result<EndpointIdentity | null>> {
  const saved = await savedConnection.load();
  if (!saved.ok) return saved;
  if (!saved.value) return { ok: true, value: null };
  if (!saved.value.textSharingAllowed) return sharingRequired;
  const validated = validateConnection(saved.value.settings);
  return validated.ok
    ? { ok: true, value: { destination: validated.value.url, modelId: validated.value.modelId } }
    : validated;
}

export async function getConfiguredProvider(
  expected: EndpointIdentity,
  fetch: FetchTransport,
  limits?: Parameters<typeof createOpenAICompatibleProvider>[2],
) {
  const saved = await savedConnection.load();
  if (!saved.ok) return saved;
  if (!saved.value)
    return {
      ok: false,
      error: { code: 'credential_unavailable', message: 'Save an AI connection first.' },
    } as const;
  if (!saved.value.textSharingAllowed) return sharingRequired;
  const { settings } = saved.value;
  const result = createOpenAICompatibleProvider(
    settings,
    (url, init) => {
      if (!savedConnection.mayShareText(settings.baseUrl))
        throw new ProviderFailure('text_sharing_required');
      return fetch(url, init);
    },
    limits,
  );
  if (!result.ok) return result;
  if (
    result.value.destination !== expected.destination ||
    result.value.modelId !== expected.modelId
  )
    return {
      ok: false,
      error: {
        code: 'credential_unavailable',
        message: 'The connection changed. Review the new endpoint before sending another request.',
      },
    } as const;
  return result;
}
