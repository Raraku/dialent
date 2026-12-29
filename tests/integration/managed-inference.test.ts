import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestIdSchema } from '@/domain/contracts';
import type { ModelRequest } from '@/services/ports';
import type { FetchTransport } from '@/services/inference/openai-compatible';

import {
  getConfiguredProvider,
  getEndpointIdentity,
} from '@/services/inference/configured-provider';

const state = vi.hoisted(() => ({
  appProof: vi.fn(async () => ({ 'X-Dialent-Assertion': 'signed-chat' })),
  model: null as string | null,
  consent: true,
  token: null as string | null,
  readPersonal: vi.fn(async () => ({
    ok: true as const,
    value: {
      textSharingAllowed: true,
      openRouterWebToolsAllowed: false,
      settings: {
        baseUrl: 'https://personal.example/v1',
        modelId: 'personal/model',
        apiKey: 'personal-key',
        streaming: false,
      },
    },
  })),
}));

vi.hoisted(() => {
  vi.stubEnv('EXPO_PUBLIC_DIALENT_URL', 'https://managed.example');
  vi.stubEnv('EXPO_PUBLIC_DIALENT_SANDBOX_URL', '');
});
vi.mock('@/services/managed/platform', () => ({
  deviceServicesAvailable: true,
  accountBridge: {
    appProof: state.appProof,
    newRequestID: () => 'a1111111-1111-4111-8111-111111111111',
  },
}));
vi.mock('@/services/managed/client', async (original) => ({
  ...(await original<typeof import('@/services/managed/client')>()),
  readSession: async () => state.token && { token: state.token },
}));
vi.mock('@/services/managed/preferences', () => ({
  readServices: async () => ({ model: state.model, managedTextSharingAllowed: state.consent }),
  activeServices: () => ({ model: state.model, managedTextSharingAllowed: state.consent }),
}));
vi.mock('@/services/inference/connection-keychain', () => ({
  savedConnection: { load: state.readPersonal, mayShareText: () => true },
}));

const managedModel = 'google/gemma-4-31b-it';
const modelRequest: ModelRequest = {
  request_id: requestIdSchema.parse('managed-test'),
  generation: 1,
  purpose: 'conversation',
  instructions: 'Respond to the user.',
  messages: [{ role: 'user', content: 'Hello' }],
};

describe('managed and personal inference selection', () => {
  beforeEach(() => {
    state.model = null;
    state.consent = true;
    state.token = null;
    state.readPersonal.mockClear();
    state.appProof.mockClear();
  });

  it('blocks managed requests before consent and after revocation without falling back to personal keys', async () => {
    state.model = managedModel;
    state.token = 'server-session';
    state.consent = false;
    expect(await getEndpointIdentity()).toMatchObject({
      ok: false,
      error: { code: 'text_sharing_required' },
    });
    state.consent = true;
    const selected = await getEndpointIdentity();
    if (!selected.ok || !selected.value) throw new Error('expected a managed model');
    const send = vi.fn<FetchTransport>();
    const provider = await getConfiguredProvider(selected.value, send);
    if (!provider.ok) throw new Error(provider.error.message);
    state.consent = false;
    const events = await Array.fromAsync(
      provider.value.provider.stream(modelRequest, new AbortController().signal),
    );
    expect(events.at(-1)?.payload).toMatchObject({
      type: 'response.failed',
      code: 'text_sharing_required',
    });
    expect(send).not.toHaveBeenCalled();
    expect(state.appProof).not.toHaveBeenCalled();
    expect(state.readPersonal).not.toHaveBeenCalled();
  });

  it('uses a server session and request ID only for the opted-in managed model', async () => {
    state.model = managedModel;
    state.token = 'server-session';
    const send = vi.fn<FetchTransport>().mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'Hi' }, finish_reason: 'stop' }] }),
        {
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );
    const selected = await getEndpointIdentity();
    if (!selected.ok || !selected.value) throw new Error('expected a managed model');
    const provider = await getConfiguredProvider(selected.value, send);
    if (!provider.ok) throw new Error(provider.error.message);
    const events = await Array.fromAsync(
      provider.value.provider.stream(modelRequest, new AbortController().signal),
    );
    expect(events.at(-1)?.payload.type).toBe('response.completed');
    expect(state.readPersonal).not.toHaveBeenCalled();
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe('https://managed.example/v1/chat/completions');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer server-session');
    expect(new Headers(init.headers).get('X-Request-ID')).toMatch(/^a111/);
    expect(new Headers(init.headers).get('X-Dialent-Assertion')).toBe('signed-chat');
    expect(state.appProof).toHaveBeenCalledExactlyOnceWith(
      url,
      'POST',
      'Bearer server-session',
      new Headers(init.headers).get('X-Request-ID'),
      init.body,
    );
  });

  it('keeps the personal route available without a server session', async () => {
    expect(await getEndpointIdentity()).toEqual({
      ok: true,
      value: {
        destination: 'https://personal.example/v1/chat/completions',
        modelId: 'personal/model',
      },
    });
    expect(state.readPersonal).toHaveBeenCalledOnce();
  });

  it('requires sign-in for an opted-in managed model and exposes exhausted credits', async () => {
    state.model = managedModel;
    expect(await getEndpointIdentity()).toMatchObject({
      ok: false,
      error: { code: 'managed_account_required' },
    });
    state.token = 'server-session';
    const selected = await getEndpointIdentity();
    if (!selected.ok || !selected.value) throw new Error('expected a managed model');
    const provider = await getConfiguredProvider(
      selected.value,
      async () => new Response(null, { status: 402 }),
    );
    if (!provider.ok) throw new Error(provider.error.message);
    const events = await Array.fromAsync(
      provider.value.provider.stream(modelRequest, new AbortController().signal),
    );
    expect(events.at(-1)?.payload).toMatchObject({
      type: 'response.failed',
      code: 'insufficient_credits',
    });
    expect(state.readPersonal).not.toHaveBeenCalled();
  });
});
