import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({
  appProof: vi.fn(async () => ({ 'X-Dialent-Assertion': 'signed-guest-request' })),
  storage: new Map<string, string>(),
  storeEnvironment: vi.fn<() => Promise<'sandbox' | 'production' | null>>(),
  signIn: vi.fn<() => Promise<string | null>>(),
  fetch: vi.fn<(url: string, init: RequestInit) => Promise<Response>>(),
  save: vi.fn<(key: string, value: string | null) => Promise<void>>(),
}));
const sdk = vi.hoisted(() => ({
  id: '',
  isConfigured: async () => Boolean(sdk.id),
  configure: vi.fn(({ appUserID }: { appUserID: string }) => {
    sdk.id = appUserID;
  }),
  getAppUserID: vi.fn(async (): Promise<string> => sdk.id),
  logIn: vi.fn(async (id: string) => {
    sdk.id = id;
  }),
  logOut: vi.fn(async () => {
    sdk.id = '';
  }),
  PRODUCT_CATEGORY: { SUBSCRIPTION: 'subscription', NON_SUBSCRIPTION: 'refill' },
  getProducts: vi.fn(async (ids: string[]) => ids.map((identifier) => ({ identifier }))),
  purchaseStoreProduct: vi.fn(async () => undefined),
  restorePurchases: vi.fn(async () => undefined),
}));
vi.mock('react-native-purchases', () => ({ default: sdk }));
vi.mock('@/services/managed/platform', () => ({
  deviceServicesAvailable: true,
  accountBridge: device,
}));
vi.mock('@/services/managed/preferences', () => ({
  readPrivate: async (key: string) => device.storage.get(key) ?? null,
  writePrivate: device.save,
}));
vi.mock('@/services/inference/native-fetch', () => ({ nativeFetch: device.fetch }));

const sandbox = 'https://api-dev.dialent.app';
const production = 'https://api.dialent.app';
const guest = {
  account_id: 'b1111111-1111-4111-8111-111111111111',
  token: 'g'.repeat(43),
  guest: true as const,
};
const apple = { account_id: 'a1111111-1111-4111-8111-111111111111', token: 'a'.repeat(43) };
const billingProducts = [
  { id: 'pack', kind: 'refill' as const, credits: 100 },
  { id: 'sub', kind: 'subscription' as const, credits: 500 },
];

describe('guest credits on iPhone', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    sdk.id = '';
    device.storage.clear();
    device.save.mockImplementation(async (key, value) => {
      if (value === null) device.storage.delete(key);
      else device.storage.set(key, value);
    });
    vi.stubEnv('EXPO_PUBLIC_DIALENT_URL', production);
    vi.stubEnv('EXPO_PUBLIC_DIALENT_SANDBOX_URL', sandbox);
    vi.stubEnv('EXPO_PUBLIC_REVENUECAT_IOS_API_KEY', 'test_public');
    device.storeEnvironment.mockResolvedValue('sandbox');
    device.signIn.mockResolvedValue('proof');
    device.fetch.mockImplementation(async (url, init) => {
      if (url === sandbox + '/v1/auth/guest') return Response.json(guest);
      if (url === sandbox + '/v1/auth/challenge') return Response.json({ nonce: 'challenge' });
      if (url === sandbox + '/v1/auth/apple/link') return Response.json(apple);
      if (url === sandbox + '/v1/credits') {
        const total =
          new Headers(init.headers).get('Authorization') === 'Bearer ' + guest.token ? 90 : 140;
        return Response.json({ total, refill: total, subscription: 0, starter: 0 });
      }
      if (url.endsWith('/auth/sign-out') || url.endsWith('/account/guest/delete'))
        return new Response(null, { status: 204 });
      throw new Error('Unexpected request to ' + url);
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('uses the stored guest ID for both products and switches billing identities only after a successful link', async () => {
    const client = await import('@/services/managed/client');
    const billing = await import('@/services/managed/purchases');
    expect(await client.readSession()).toBeNull();
    expect(device.fetch).not.toHaveBeenCalled();
    const current = await client.startGuest();
    expect(current).toEqual(guest);
    expect(new Headers(device.fetch.mock.calls[0]?.[1].headers).get('X-Dialent-Assertion')).toBe(
      'signed-guest-request',
    );
    expect(await client.startGuest()).toEqual(guest);
    expect(device.fetch).toHaveBeenCalledTimes(1);
    const products = await billing.readStoreProducts(current, billingProducts);
    expect(sdk.configure).toHaveBeenCalledWith({
      apiKey: 'test_public',
      appUserID: guest.account_id,
    });
    expect(products.map((p) => p.identifier).sort()).toEqual(['pack', 'sub']);
    for (const product of products)
      expect(await billing.purchaseCredits(current, product)).toBe(true);
    expect(sdk.purchaseStoreProduct).toHaveBeenCalledTimes(2);
    expect((await client.readBalance(current)).total).toBe(90);
    expect(device.signIn).not.toHaveBeenCalled();
    await billing.restorePurchases(current);
    expect(sdk.restorePurchases).toHaveBeenCalledOnce();
    const linked = await client.signIn();
    if (!linked) throw new Error('expected Apple session');
    expect(linked).toEqual(apple);
    const [url, init] = device.fetch.mock.calls.at(-1)!;
    expect(url).toBe(sandbox + '/v1/auth/apple/link');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + guest.token);
    expect(JSON.parse(String(init.body))).toEqual({ nonce: 'challenge', identity_token: 'proof' });
    expect((await client.readBalance(linked)).total).toBe(140);
    await billing.readStoreProducts(linked, billingProducts);
    expect(sdk.logIn).toHaveBeenCalledWith(apple.account_id);
    await expect(billing.purchaseCredits(current, products[0]!)).rejects.toThrow('changed');
    expect(sdk.purchaseStoreProduct).toHaveBeenCalledTimes(2);
    expect(sdk.id).toBe(apple.account_id);
    await client.signOut();
    expect(await client.readSession()).toBeNull();
    expect(device.storage.size).toBe(0);
  });

  it('does not create a guest if StoreKit cannot determine the credit environment', async () => {
    device.storeEnvironment.mockResolvedValue(null);
    const client = await import('@/services/managed/client');
    await expect(client.startGuest()).rejects.toThrow('Could not verify the App Store');
    expect(device.fetch).not.toHaveBeenCalled();
    expect(device.storage.size).toBe(0);
    expect(sdk.configure).not.toHaveBeenCalled();
  });

  it('keeps the guest after cancellation and blocks a purchase on the wrong billing ID', async () => {
    const client = await import('@/services/managed/client');
    const billing = await import('@/services/managed/purchases');
    const current = await client.startGuest();
    const [product] = await billing.readStoreProducts(current, billingProducts);
    sdk.purchaseStoreProduct.mockRejectedValueOnce({ userCancelled: true });
    expect(await billing.purchaseCredits(current, product!)).toBe(false);
    expect(await client.readSession()).toEqual(guest);
    sdk.id = apple.account_id;
    sdk.logIn.mockResolvedValueOnce(undefined);
    await expect(billing.purchaseCredits(current, product!)).rejects.toThrow('Could not connect');
    expect(sdk.purchaseStoreProduct).toHaveBeenCalledOnce();
    expect(await billing.purchaseCredits(current, product!)).toBe(true);
    expect(sdk.id).toBe(guest.account_id);
  });

  it('retains the guest secret across app restarts, local resets, and switching storefront environments', async () => {
    const client = await import('@/services/managed/client');
    await client.startGuest();
    await client.signOut();
    await client.resetLocalSessions();
    vi.resetModules();
    device.storeEnvironment.mockResolvedValue('production');
    const prod = await import('@/services/managed/client');
    expect(await prod.readSession()).toBeNull();
    device.fetch.mockResolvedValueOnce(
      Response.json({ ...guest, account_id: apple.account_id, token: 'p'.repeat(43) }),
    );
    await prod.startGuest();
    expect(device.storage.size).toBe(2);
    vi.resetModules();
    device.storeEnvironment.mockResolvedValue('sandbox');
    const again = await import('@/services/managed/client');
    expect(await again.readSession()).toMatchObject(guest);
    await again.startGuest();
    expect(device.fetch).toHaveBeenCalledTimes(2);
  });

  it('keeps the guest credential when Apple is cancelled, linking fails or Keychain cannot store the new session', async () => {
    const client = await import('@/services/managed/client');
    await client.startGuest();
    device.signIn.mockResolvedValueOnce(null);
    expect(await client.signIn()).toBeNull();
    expect(await client.readSession()).toEqual(guest);
    device.fetch
      .mockResolvedValueOnce(Response.json({ nonce: 'challenge' }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(client.signIn()).rejects.toMatchObject({ status: 403 });
    expect(await client.readSession()).toEqual(guest);
    device.save.mockRejectedValueOnce(new Error('locked'));
    await expect(client.signIn()).rejects.toThrow('locked');
    expect(await client.readSession()).toEqual(guest);
    expect(await client.signIn()).toEqual(apple);
  });

  it('does not make a guest available for purchases before saving it in Keychain', async () => {
    const client = await import('@/services/managed/client');
    device.save.mockRejectedValueOnce(new Error('locked'));
    await expect(client.startGuest()).rejects.toThrow('locked');
    expect(await client.readSession()).toBeNull();
    expect(sdk.configure).not.toHaveBeenCalled();
  });

  it('preserves legacy Apple sessions and never links them as guests', async () => {
    device.storage.set(
      'repartee.account-session.v1',
      JSON.stringify({ ...apple, origin: sandbox }),
    );
    const client = await import('@/services/managed/client');
    expect(await client.startGuest()).toMatchObject(apple);
    expect(device.fetch).not.toHaveBeenCalled();
    await client.signOut();
    expect(device.storage.size).toBe(0);
    expect(await client.startGuest()).toEqual(guest);
  });

  it('deletes a guest using its own credential without an Apple prompt', async () => {
    const client = await import('@/services/managed/client');
    const current = await client.startGuest();
    expect(await client.deleteAccount(current)).toBe(true);
    const [url, init] = device.fetch.mock.calls.at(-1)!;
    expect(url).toBe(sandbox + '/v1/account/guest/delete');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + guest.token);
    expect(device.signIn).not.toHaveBeenCalled();
  });
});
