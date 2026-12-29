import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { z } from 'zod';
import type { FetchTransport } from '@/services/inference/openai-compatible';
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
  if (!sandboxSetting) return primaryURL === 'https://api-dev.dialent.app';
  return storeOrigin !== null && storeOrigin === sandboxURL;
}

const legacySessionKey = 'repartee.account-session.v1';
// Installing a TestFlight build over a store build must not replace a guest's
// only credential on the other backend.
const sessionKey = (origin: string) =>
  'repartee.account-session.v2.' + bytesToHex(sha256(utf8ToBytes(origin)));
const appleSchema = z.object({ account_id: z.uuid(), token: z.string().length(43) });
const sessionSchema = appleSchema.extend({ guest: z.literal(true).optional() });
const storedSession = sessionSchema.extend({ origin: z.string() });
export type ManagedSession = z.infer<typeof sessionSchema>;
let session: ManagedSession | null | undefined;

async function storeSession(value: ManagedSession, origin: string) {
  await writePrivate(sessionKey(origin), JSON.stringify({ ...value, origin }));
  session = value;
  return value;
}

export async function readSession() {
  const origin = await getManagedBaseURL();
  if (!origin) return null;
  if (session !== undefined) return session;
  const raw = await readPrivate(sessionKey(origin));
  const stored = raw ?? (await readPrivate(legacySessionKey));
  const value = stored ? storedSession.parse(JSON.parse(stored)) : null;
  if (session === undefined) session = value?.origin === origin ? value : null;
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
          ? 'Check your balance in Credits & providers to reconnect.'
          : status === 402
            ? 'You’re out of credits. Open Credits & providers in Settings to refill.'
            : status === 429
              ? 'Dialent is busy. Wait a moment and try again.'
              : 'Could not reach Dialent services. Try again.'),
    );
  }
}

export class AppVerificationError extends ManagedServiceError {
  constructor() {
    super(
      403,
      'Could not verify Dialent. Use the latest App Store version on iOS 27 or later, or connect your own provider.',
    );
  }
}

export async function fetchWithAppProof(url: string, init: RequestInit, send: FetchTransport) {
  const origin = await getManagedBaseURL();
  if (
    !accountBridge ||
    !origin ||
    !url.startsWith(origin + '/v1/') ||
    (init.body != null && typeof init.body !== 'string')
  )
    throw new AppVerificationError();
  for (let attempt = 0; ; attempt++) {
    if (init.signal?.aborted) throw init.signal.reason;
    const headers = new Headers(init.headers);
    try {
      const proof = await accountBridge.appProof(
        url,
        init.method ?? 'GET',
        headers.get('Authorization') ?? '',
        headers.get('X-Request-ID') ?? '',
        init.body ?? '',
      );
      for (const [name, value] of Object.entries(proof)) headers.set(name, value);
    } catch {
      throw new AppVerificationError();
    }
    if (init.signal?.aborted) throw init.signal.reason;
    const response = await send(url, { ...init, headers });
    if (response.redirected || (response.url && response.url !== url)) return response;
    const result = response.headers.get('X-Dialent-Attest');
    if (result === 'rejected' && response.status === 403) throw new AppVerificationError();
    // Only a stale assertion can retry. Never resubmit an ambiguous payment or spend.
    if (result !== 'retry' || response.status !== 409 || attempt > 0) return response;
    await response.body?.cancel();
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
  const response = await fetchWithAppProof(url, requestInit, nativeFetch);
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
  const timeout = setTimeout(cancel, 30_000);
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

let changingAccount = false;

async function changeAccount<T>(action: () => Promise<T>) {
  if (changingAccount)
    throw new ManagedServiceError(409, 'Wait for the current account change to finish.');
  changingAccount = true;
  try {
    return await action();
  } finally {
    changingAccount = false;
  }
}

export function startGuest() {
  return changeAccount(async () => {
    const origin = await getManagedBaseURL(true);
    if (!origin) throw storeEnvironmentUnavailable();
    const current = await readSession();
    if (current) return current;
    const guest = await json('/auth/guest', appleSchema.extend({ guest: z.literal(true) }), {
      method: 'POST',
    });
    // No purchase can start until the only copy of the guest secret is durable.
    return storeSession(guest, origin);
  });
}

export function signIn() {
  return changeAccount(appleSignIn);
}

async function appleSignIn() {
  if (!accountBridge || !managedServicesConfigured)
    throw new Error('Sign in requires a current iPhone build.');
  const origin = await getManagedBaseURL(true);
  if (!origin) throw storeEnvironmentUnavailable();
  const current = await readSession();
  const { nonce } = await json('/auth/challenge', z.object({ nonce: z.string().max(256) }));
  const identityToken = await accountBridge.signIn(nonce);
  if (!identityToken) return null;
  const value = await json(
    current?.guest ? '/auth/apple/link' : '/auth/apple',
    appleSchema,
    {
      method: 'POST',
      body: JSON.stringify({ nonce, identity_token: identityToken }),
    },
    current?.guest ? current.token : undefined,
  );
  return storeSession(value, origin);
}

export async function deleteAccount(current: ManagedSession) {
  if (current.guest) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      await request(
        '/account/guest/delete',
        {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({ account_id: current.account_id }),
        },
        current.token,
      );
    } catch {
      throw new Error('Could not confirm guest account deletion. Try again.');
    } finally {
      clearTimeout(timeout);
    }
    return true;
  }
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
    if (cause instanceof AppVerificationError) throw cause;
    if (cause instanceof ManagedServiceError && cause.status === 403)
      throw new Error('Confirm deletion with the Apple account you used to sign in to Dialent.');
    throw new Error('Could not confirm account deletion. Try again.');
  }
  return true;
}

export function signOut() {
  return changeAccount(endAppleSession);
}

async function endAppleSession() {
  const current = await readSession();
  if (current && !current.guest) {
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
  const origin = await getManagedBaseURL();
  if (!origin) throw storeEnvironmentUnavailable();
  const old = await readPrivate(legacySessionKey);
  if (old && JSON.parse(old).origin === origin) await writePrivate(legacySessionKey, null);
  await writePrivate(sessionKey(origin), null);
  session = null;
}

// A library reset can discard Apple sessions, but must never discard the
// only proof of ownership of a guest's purchases.
export function resetLocalSessions() {
  return changeAccount(async () => {
    if (!deviceServicesAvailable) return;
    await writePrivate(legacySessionKey, null);
    for (const origin of [primaryURL, sandboxURL]) {
      if (!origin) continue;
      const key = sessionKey(origin);
      const stored = await readPrivate(key);
      if (stored && !storedSession.parse(JSON.parse(stored)).guest) await writePrivate(key, null);
    }
    session = undefined;
  });
}

const creditAmount = z.number().int().nonnegative();
export const creditProduct = z.object({
  id: z.string(),
  kind: z.enum(['subscription', 'refill']),
  credits: creditAmount,
});
const catalogSchema = z.object({
  guest_credits: z.boolean().default(false),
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
