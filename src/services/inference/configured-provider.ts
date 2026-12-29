import {
  AppVerificationError,
  fetchWithAppProof,
  getManagedBaseURL,
  managedServicesConfigured,
  newManagedRequestId,
  readSession,
} from '@/services/managed/client';
import { activeServices, readServices } from '@/services/managed/preferences';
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

const managedError = (code: 'managed_account_required' | 'storage_unavailable') =>
  ({
    ok: false,
    error: {
      code,
      message:
        code === 'storage_unavailable'
          ? 'Could not read provider settings. Unlock this iPhone and try again.'
          : modelErrorMessage(code),
    },
  }) as const;

async function managedIdentity(): Promise<Result<EndpointIdentity | null>> {
  try {
    const { model, managedTextSharingAllowed } = await readServices();
    if (!model) return { ok: true, value: null };
    const baseURL = await getManagedBaseURL();
    if (!baseURL)
      return {
        ok: false,
        error: {
          code: 'endpoint_unavailable',
          message:
            'Dialent models are unavailable in this build. Choose your AI connection in Settings.',
        },
      };
    if (!managedTextSharingAllowed) return sharingRequired;
    if (!(await readSession())) return managedError('managed_account_required');
    return { ok: true, value: { destination: baseURL + '/v1/chat/completions', modelId: model } };
  } catch {
    return managedError('storage_unavailable');
  }
}

async function managedProvider(
  selected: EndpointIdentity,
  expected: EndpointIdentity,
  fetch: FetchTransport,
  limits: ProviderLimits = {},
) {
  if (selected.destination !== expected.destination || selected.modelId !== expected.modelId)
    return changedConnection;
  const [session, baseURL] = await Promise.all([readSession(), getManagedBaseURL()]);
  if (!session || !baseURL) return managedError('managed_account_required');
  return createOpenAICompatibleProvider(
    {
      baseUrl: baseURL + '/v1',
      modelId: expected.modelId,
      apiKey: session.token,
      streaming: true,
      legacyTokenLimit: true,
    },
    async (url, init) => {
      const checkAccess = async () => {
        if (
          activeServices()?.model !== expected.modelId ||
          (await readSession())?.token !== session.token
        )
          throw new ProviderFailure('cancelled');
        if (!activeServices()?.managedTextSharingAllowed)
          throw new ProviderFailure('text_sharing_required');
      };
      await checkAccess();
      const headers = new Headers(init.headers);
      headers.set('X-Request-ID', newManagedRequestId());
      const response = await fetchWithAppProof(
        url,
        { ...init, headers },
        async (address, signed) => {
          await checkAccess();
          return fetch(address, signed);
        },
      ).catch((cause) => {
        if (cause instanceof AppVerificationError)
          throw new ProviderFailure('endpoint_unavailable', cause.message);
        throw cause;
      });
      if (!response.redirected && (!response.url || response.url === url)) {
        if (response.status === 401) throw new ProviderFailure('managed_account_required');
        if (response.status === 402) throw new ProviderFailure('insufficient_credits');
      }
      return response;
    },
    limits,
  );
}

const changedConnection = {
  ok: false,
  error: {
    code: 'credential_unavailable',
    message: 'The connection changed. Review the new endpoint before sending another request.',
  },
} as const;

export async function getEndpointIdentity(): Promise<Result<EndpointIdentity | null>> {
  const managed = await managedIdentity();
  if (!managed.ok || managed.value) return managed;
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
  const managed = await managedIdentity();
  if (!managed.ok) return managed;
  if (managed.value) return managedProvider(managed.value, expected, fetch, limits);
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
  const managed = await managedIdentity();
  if (!managed.ok) return () => managed;
  if (managed.value) {
    const provider = await managedProvider(managed.value, expected, fetch);
    return () => provider;
  }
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
      if (managedServicesConfigured && activeServices()?.model)
        throw new ProviderFailure('cancelled');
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
    return changedConnection;
  return result;
}
