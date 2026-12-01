import type { Result } from '@/domain/contracts';
import { deviceFirecrawlPermission } from '@/services/storage/device-store';

const item = 'repartee.firecrawl.key.v1';
const keychainService = 'app.repartee.search';

function unavailable(message: string): Result<never> {
  return { ok: false, error: { code: 'storage_unavailable', message } };
}

let pending: Promise<unknown> = Promise.resolve();
function serial<T>(operation: () => Promise<T>): Promise<T> {
  const next = pending.then(operation);
  pending = next.catch(() => undefined);
  return next;
}

export const savedFirecrawl = {
  mayUse() {
    return deviceFirecrawlPermission().read();
  },
  load: () =>
    serial(async (): Promise<Result<string | null>> => {
      try {
        // A fresh installation must never reuse credentials left in Keychain.
        if (!deviceFirecrawlPermission().read()) return { ok: true, value: null };
        const store = await import('expo-secure-store');
        const key = await store.getItemAsync(item, { keychainService });
        return { ok: true, value: key };
      } catch {
        return unavailable('Could not read the Firecrawl key. Unlock your iPhone and try again.');
      }
    }),
  save: (value: string) =>
    serial(async (): Promise<Result<void>> => {
      const key = value.trim();
      if (!key || key.length > 2048 || /[^!-~]/u.test(key))
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: 'Enter a Firecrawl API key without spaces or line breaks.',
          },
        };
      try {
        const permission = deviceFirecrawlPermission();
        const enabled = permission.read();
        const store = await import('expo-secure-store');
        await store.setItemAsync(item, key, {
          keychainService,
          keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        });
        if (!enabled) permission.write(true);
        return { ok: true, value: undefined };
      } catch {
        return unavailable('Could not save the Firecrawl key. Unlock your iPhone and try again.');
      }
    }),
  clear: () =>
    serial(async (): Promise<Result<void>> => {
      try {
        const store = await import('expo-secure-store');
        await store.deleteItemAsync(item, { keychainService });
        deviceFirecrawlPermission().write(false);
        return { ok: true, value: undefined };
      } catch {
        return unavailable('Could not remove the Firecrawl key. Unlock your iPhone and try again.');
      }
    }),
};
