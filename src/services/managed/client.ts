import { z } from 'zod';
import { readJson } from '@/services/inference/sse';
import { readPrivate, writePrivate } from './preferences';

import { accountBridge, deviceServicesAvailable } from './platform';

export function newManagedRequestId() {
  if (!accountBridge) throw new Error('Install a current Dialent build to use managed services.');
  return accountBridge.newRequestID();
}

function serviceURL(raw: string | undefined) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash
      ? url.origin
      : null;
  } catch {
    return null;
  }
}

const primaryURL = serviceURL(
  process.env.EXPO_PUBLIC_DIALENT_URL?.trim() || process.env.EXPO_PUBLIC_REPARTEE_URL?.trim(),
);
const sandboxSetting =
  process.env.EXPO_PUBLIC_DIALENT_SANDBOX_URL?.trim() ||
  (primaryURL === 'https://api.dialent.app' ? 'https://api-dev.dialent.app' : undefined);
const sandboxURL = serviceURL(sandboxSetting);
export const managedServicesConfigured =
  deviceServicesAvailable &&
  Boolean(primaryURL && (!sandboxSetting || (sandboxURL && sandboxURL !== primaryURL)));
let storeOrigin: string | null = null;
let storeLookup: Promise<string | null> | undefined;

function verifyStoreOrigin(refresh: boolean) {
  if (storeOrigin) return Promise.resolve(storeOrigin);
  return (storeLookup ??= Promise.resolve()
    .then(() => accountBridge?.storeEnvironment?.(refresh))
    .then((environment) => {
      storeOrigin =
        environment === 'sandbox' ? sandboxURL : environment === 'production' ? primaryURL : null;
      return storeOrigin;
    })
    .catch(() => null)
    .finally(() => {
      storeLookup = undefined;
    }));
}

export async function getManagedBaseURL(refreshStoreTransaction = false) {
  if (!managedServicesConfigured) return null;
  if (!sandboxSetting) return primaryURL;
  const origin = await verifyStoreOrigin(false);
  return origin ?? (refreshStoreTransaction ? verifyStoreOrigin(true) : null);
}

export function usesSandboxCredits() {
  return storeOrigin !== null && storeOrigin === sandboxURL;
}

const sessionKey = 'repartee.account-session.v1';
const sessionSchema = z.object({ account_id: z.uuid(), token: z.string().min(43).max(43) });
export type ManagedSession = z.infer<typeof sessionSchema>;
let session: ManagedSession | null | undefined;

export async function readSession() {
  const origin = await getManagedBaseURL();
  if (!origin) return null;
  if (session !== undefined) return session;
  const raw = await readPrivate(sessionKey);
  const stored = raw
    ? sessionSchema.extend({ origin: z.string() }).safeParse(JSON.parse(raw))
    : null;
  if (session === undefined)
    session = stored?.success && stored.data.origin === origin ? stored.data : null;
  return session;
}

export class ManagedServiceError extends Error {
  constructor(
    readonly status: number,
    message?: string,
  ) {
    super(
      message ??
        (status === 401
          ? 'Sign in to Dialent again to use your credits.'
          : status === 402
            ? 'You’re out of credits. Open Credits & providers in Settings to refill.'
            : status === 429
              ? 'Dialent is busy. Wait a moment and try again.'
              : 'Could not reach Dialent services. Try again.'),
    );
  }
}

async function request(path: string, init: RequestInit, token?: string) {
  const origin = await getManagedBaseURL();
  if (!origin) {
    if (managedServicesConfigured) throw storeEnvironmentUnavailable();
    throw new Error('Dialent services are unavailable in this build.');
  }
  const url = origin + '/v1' + path;
  const requestInit: RequestInit = {
    ...init,
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'manual',
    signal: init.signal ?? null,
    headers: {
      Accept: 'application/json',
      'Cache-Control': 'no-store',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  };
  const { nativeFetch } = await import('@/services/inference/native-fetch');
  const response = await nativeFetch(url, requestInit);
  if (response.redirected || (response.url && response.url !== url))
    throw new Error('Dialent returned an unexpected redirect.');
  if (response.status < 200 || response.status >= 300)
    throw new ManagedServiceError(response.status);
  return response;
}

function storeEnvironmentUnavailable() {
  return new ManagedServiceError(
    503,
    'Could not verify the App Store. Check that you’re signed into the App Store and try again.',
  );
}

async function json<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}, token?: string) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 15_000);
  init.signal?.addEventListener('abort', cancel);
  if (init.signal?.aborted) cancel();
  try {
    const response = await request(path, { ...init, signal: controller.signal }, token);
    if (!response.body) throw new Error('Dialent returned an empty response.');
    return schema.parse(await readJson(response.body, controller.signal));
  } finally {
    clearTimeout(timeout);
    init.signal?.removeEventListener('abort', cancel);
  }
}

export async function signIn() {
  if (!accountBridge || !managedServicesConfigured)
    throw new Error('Sign in requires a current iPhone build.');
  const origin = await getManagedBaseURL(true);
  if (!origin) throw storeEnvironmentUnavailable();
  const { nonce } = await json('/auth/challenge', z.object({ nonce: z.string().max(256) }));
  const identityToken = await accountBridge.signIn(nonce);
  if (!identityToken) return null;
  const value = await json('/auth/apple', sessionSchema, {
    method: 'POST',
    body: JSON.stringify({ nonce, identity_token: identityToken }),
  });
  await writePrivate(sessionKey, JSON.stringify({ ...value, origin }));
  session = value;
  return value;
}

export async function deleteAccount(current: ManagedSession) {
  if (!accountBridge?.confirmAccountDeletion || !managedServicesConfigured)
    throw new Error('Account deletion requires a current iPhone build.');
  try {
    const { nonce } = await json('/auth/challenge', z.object({ nonce: z.string().max(256) }));
    const credential = await accountBridge.confirmAccountDeletion(nonce);
    if (!credential) return false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      await request('/account/delete', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          account_id: current.account_id,
          nonce,
          identity_token: credential.identityToken,
          authorization_code: credential.authorizationCode,
        }),
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch (cause) {
    if (cause instanceof ManagedServiceError && cause.status === 403)
      throw new Error('Confirm deletion with the Apple account you used to sign in to Dialent.');
    throw new Error('Could not confirm account deletion. Try again.');
  }
  return true;
}

export async function signOut() {
  const current = await readSession();
  if (current) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5_000);
      try {
        await request(
          '/auth/sign-out',
          { method: 'POST', signal: controller.signal },
          current.token,
        );
      } finally {
        clearTimeout(timeout);
      }
    } finally {
      await clearSession();
    }
  }
}

export async function clearSession() {
  if (deviceServicesAvailable) await writePrivate(sessionKey, null);
  session = null;
}

const creditAmount = z.number().int().nonnegative();
export const creditProduct = z.object({
  id: z.string(),
  kind: z.enum(['subscription', 'refill']),
  credits: creditAmount,
});
const catalogSchema = z.object({
  models: z.array(z.object({ id: z.string(), label: z.string(), credits: creditAmount })),
  products: z.array(creditProduct),
  stt_credits: creditAmount,
  tts_credits: creditAmount,
  tts_characters: z.number().int().positive(),
});
const balanceSchema = z.object({
  total: creditAmount,
  subscription: creditAmount,
  refill: creditAmount,
  starter: creditAmount,
});

export type CreditCatalog = z.infer<typeof catalogSchema>;
export type CreditBalance = z.infer<typeof balanceSchema>;
export type CreditProduct = z.infer<typeof creditProduct>;
export const readCatalog = (signal?: AbortSignal) =>
  json('/catalog', catalogSchema, { signal: signal ?? null });
export const readBalance = (current: ManagedSession, signal?: AbortSignal) =>
  json('/credits', balanceSchema, { signal: signal ?? null }, current.token);
