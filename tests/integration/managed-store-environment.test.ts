import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({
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
      expect(device.writePrivate).toHaveBeenCalledWith(
        expect.any(String),
        JSON.stringify({ ...account, origin }),
      );
      expect(device.storeEnvironment).toHaveBeenCalledExactlyOnceWith(false);
    },
  );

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
    expect(device.fetch.mock.calls[0]?.[0]).toBe(sandbox + '/v1/auth/challenge');
  });
});
