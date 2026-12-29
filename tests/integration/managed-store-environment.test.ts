import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({
  appProof: vi.fn<(...args: string[]) => Promise<Record<string, string>>>(),
  storeEnvironment: vi.fn<(refresh: boolean) => Promise<'sandbox' | 'production' | null>>(),
  signIn: vi.fn(async () => 'apple-identity'),
  readPrivate: vi.fn<() => Promise<string | null>>(),
  writePrivate: vi.fn<(key: string, value: string | null) => Promise<void>>(),
  fetch: vi.fn<(url: string, init: RequestInit) => Promise<Response>>(),
}));

vi.mock('@/services/managed/platform', () => ({
  deviceServicesAvailable: true,
  accountBridge: device,
}));
vi.mock('@/services/managed/preferences', () => device);
vi.mock('@/services/inference/native-fetch', () => ({ nativeFetch: device.fetch }));

const production = 'https://api.dialent.app';
const sandbox = 'https://api-dev.dialent.app';
const account = { account_id: 'a1111111-1111-4111-8111-111111111111', token: 'a'.repeat(43) };
const balance = { total: 100, refill: 100, subscription: 0, starter: 0 };

describe('App Store environments for Dialent accounts and credits', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    vi.stubEnv('EXPO_PUBLIC_DIALENT_URL', production);
    vi.stubEnv('EXPO_PUBLIC_DIALENT_SANDBOX_URL', sandbox);
    device.readPrivate.mockResolvedValue(null);
    device.signIn.mockResolvedValue('apple-identity');
    device.appProof.mockResolvedValue({ 'X-Dialent-Assertion': 'signed-request' });
    device.fetch.mockImplementation(async (url) => {
      if (url.endsWith('/auth/challenge')) return Response.json({ nonce: 'challenge' });
      if (url.endsWith('/auth/apple')) return Response.json(account);
      if (url.endsWith('/credits')) return Response.json(balance);
      throw new Error(`Unexpected request to ${url}`);
    });
  });

  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['sandbox', sandbox, production],
    ['production', production, sandbox],
  ] as const)(
    'keeps the %s sign-in, session, and balance on one backend',
    async (environment, origin, other) => {
      device.storeEnvironment.mockResolvedValue(environment);
      device.readPrivate.mockResolvedValue(JSON.stringify({ ...account, origin: other }));
      const client = await import('@/services/managed/client');
      expect(await client.readSession()).toBeNull();
      expect(await client.signIn()).toEqual(account);
      expect(await client.readBalance(account)).toEqual(balance);
      expect(client.usesSandboxCredits()).toBe(environment === 'sandbox');
      expect(device.fetch.mock.calls.map(([url]) => url)).toEqual([
        origin + '/v1/auth/challenge',
        origin + '/v1/auth/apple',
        origin + '/v1/credits',
      ]);
      expect(new Headers(device.fetch.mock.calls[2]?.[1].headers).get('Authorization')).toBe(
        'Bearer ' + account.token,
      );
      expect(device.appProof.mock.calls).toEqual([
        [origin + '/v1/auth/challenge', 'GET', '', '', ''],
        [origin + '/v1/auth/apple', 'POST', '', '', device.fetch.mock.calls[1]?.[1].body],
        [origin + '/v1/credits', 'GET', 'Bearer ' + account.token, '', ''],
      ]);
      for (const [, init] of device.fetch.mock.calls)
        expect(new Headers(init.headers).get('X-Dialent-Assertion')).toBe('signed-request');
      expect(device.writePrivate).toHaveBeenCalledWith(
        expect.any(String),
        JSON.stringify({ ...account, origin }),
      );
      expect(device.storeEnvironment).toHaveBeenCalledExactlyOnceWith(false);
    },
  );

  it.each([false, true])(
    'offers guest purchases only with server support (%s)',
    async (supported) => {
      vi.stubEnv('EXPO_PUBLIC_DIALENT_URL', 'https://self-hosted.example');
      vi.stubEnv('EXPO_PUBLIC_DIALENT_SANDBOX_URL', '');
      device.appProof.mockResolvedValue({});
      device.fetch.mockResolvedValueOnce(
        Response.json({
          models: [],
          products: [],
          stt_credits: 0,
          tts_credits: 0,
          tts_characters: 500,
          ...(supported ? { guest_credits: true } : {}),
        }),
      );
      const client = await import('@/services/managed/client');
      expect((await client.readCatalog()).guest_credits).toBe(supported);
      expect(await client.signIn()).toEqual(account);
      expect(device.fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
        '/v1/catalog',
        '/v1/auth/challenge',
        '/v1/auth/apple',
      ]);
    },
  );

  it('fails closed when device proof is unavailable or the target is not the selected origin', async () => {
    device.storeEnvironment.mockResolvedValue('production');
    const client = await import('@/services/managed/client');
    device.appProof.mockRejectedValueOnce(new Error('unsupported device'));
    await expect(client.readCatalog()).rejects.toThrow('iOS 27');
    await expect(
      client.fetchWithAppProof(sandbox + '/v1/catalog', {}, device.fetch),
    ).rejects.toThrow('Could not verify Dialent');
    expect(device.appProof).toHaveBeenCalledTimes(1);
    expect(device.fetch).not.toHaveBeenCalled();
  });

  it('signs a new challenge only for a stale assertion and never retries a duplicate spend', async () => {
    device.storeEnvironment.mockResolvedValue('production');
    const client = await import('@/services/managed/client');
    device.fetch.mockResolvedValueOnce(
      new Response(null, {
        status: 409,
        headers: { 'X-Dialent-Attest': 'retry' },
      }),
    );
    expect(await client.readBalance(account)).toEqual(balance);
    expect(device.appProof).toHaveBeenCalledTimes(2);
    device.fetch.mockResolvedValueOnce(new Response(null, { status: 409 }));
    await expect(client.readBalance(account)).rejects.toMatchObject({ status: 409 });
    expect(device.appProof).toHaveBeenCalledTimes(3);
  });

  it('does not send requests before StoreKit verifies the environment', async () => {
    device.storeEnvironment.mockResolvedValue(null);
    const client = await import('@/services/managed/client');
    await expect(client.readCatalog()).rejects.toThrow('Could not verify the App Store');
    await expect(client.signIn()).rejects.toThrow('Could not verify the App Store');
    expect(device.signIn).not.toHaveBeenCalled();
    expect(device.fetch).not.toHaveBeenCalled();
    expect(device.storeEnvironment).toHaveBeenLastCalledWith(true);
  });

  it('refreshes StoreKit only on explicit sign-in and keeps the official sandbox default', async () => {
    vi.stubEnv('EXPO_PUBLIC_DIALENT_SANDBOX_URL', '');
    device.storeEnvironment.mockImplementation(async (refresh) => (refresh ? 'sandbox' : null));
    const client = await import('@/services/managed/client');
    expect(await client.readSession()).toBeNull();
    expect(device.storeEnvironment).toHaveBeenCalledExactlyOnceWith(false);
    expect(await client.signIn()).toEqual(account);
    expect(device.storeEnvironment).toHaveBeenLastCalledWith(true);
    expect(device.fetch.mock.calls[0]?.[0]).toBe(sandbox + '/v1/auth/challenge');
  });

  it('preserves explicitly configured single-origin development builds', async () => {
    vi.stubEnv('EXPO_PUBLIC_DIALENT_URL', sandbox);
    vi.stubEnv('EXPO_PUBLIC_DIALENT_SANDBOX_URL', '');
    const client = await import('@/services/managed/client');
    expect(await client.signIn()).toEqual(account);
    expect(device.storeEnvironment).not.toHaveBeenCalled();
    expect(client.usesSandboxCredits()).toBe(true);
    expect(device.fetch.mock.calls[0]?.[0]).toBe(sandbox + '/v1/auth/challenge');
  });
});
