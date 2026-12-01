import type { Result } from '@/domain/contracts';
import { createFirecrawlSearch } from '@/services/search/firecrawl';
import { savedFirecrawl } from '@/services/search/firecrawl-keychain';
import { savedConnection } from './connection-keychain';
import type { SavedConnection } from './saved-connection';
import { openRouterBaseUrl } from './openrouter-web';
import {
  createOpenAICompatibleProvider,
  modelErrorMessage,
  ProviderFailure,
  validateConnection,
  type FetchTransport,
} from './openai-compatible';

export type EndpointIdentity = { destination: string; modelId: string };
type ProviderLimits = Pick<
  NonNullable<Parameters<typeof createOpenAICompatibleProvider>[2]>,
  'maxTokens' | 'timeoutMs'
>;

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
  { allowWebTools = false, ...limits }: ProviderLimits & { allowWebTools?: boolean } = {},
) {
  const saved = await savedConnection.load();
  if (!saved.ok) return saved;
  const firecrawl =
    allowWebTools && saved.value?.textSharingAllowed && !canUseHostedWeb(saved.value)
      ? await savedFirecrawl.load()
      : null;
  return configuredProvider(
    expected,
    fetch,
    saved.value,
    limits,
    allowWebTools ? { firecrawlKey: firecrawl?.ok ? firecrawl.value : null } : undefined,
  );
}

export async function preparePracticeProviders(expected: EndpointIdentity, fetch: FetchTransport) {
  const [saved, firecrawl] = await Promise.all([savedConnection.load(), savedFirecrawl.load()]);
  if (!saved.ok) return () => saved;
  const opening = configuredProvider(expected, fetch, saved.value);
  const conversation = configuredProvider(
    expected,
    fetch,
    saved.value,
    {},
    {
      firecrawlKey: firecrawl.ok ? firecrawl.value : null,
    },
  );
  return (allowWebTools: boolean) => (allowWebTools ? conversation : opening);
}

function canUseHostedWeb(saved: SavedConnection) {
  return (
    saved.openRouterWebToolsAllowed &&
    saved.settings.baseUrl === openRouterBaseUrl &&
    Boolean(saved.settings.apiKey)
  );
}

function configuredProvider(
  expected: EndpointIdentity,
  fetch: FetchTransport,
  saved: SavedConnection | null,
  limits: ProviderLimits = {},
  web?: { firecrawlKey: string | null },
) {
  if (!saved)
    return {
      ok: false,
      error: { code: 'credential_unavailable', message: 'Save an AI connection first.' },
    } as const;
  if (!saved.textSharingAllowed) return sharingRequired;
  const { settings } = saved;
  const openRouterWebTools = Boolean(web) && canUseHostedWeb(saved);
  const firecrawlKey = !openRouterWebTools ? web?.firecrawlKey : null;
  const result = createOpenAICompatibleProvider(
    settings,
    (url, init) => {
      if (!savedConnection.mayShareText(settings.baseUrl))
        throw new ProviderFailure('text_sharing_required');
      if (openRouterWebTools && !savedConnection.mayUseOpenRouterWebTools())
        throw new ProviderFailure('cancelled');
      return fetch(url, init);
    },
    {
      ...limits,
      openRouterWebTools,
      ...(firecrawlKey
        ? {
            searchWeb: createFirecrawlSearch(firecrawlKey, (url, init) => {
              if (!savedFirecrawl.mayUse()) throw new ProviderFailure('cancelled');
              return fetch(url, init);
            }),
          }
        : {}),
    },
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
