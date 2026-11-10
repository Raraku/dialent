import { nativeFetch } from '@/services/inference/native-fetch';
import { AppState } from 'react-native';
import type { PreviewStore } from '@/preview/model';
import { getConfiguredProvider } from '@/services/inference/configured-provider';
import { recapReplyLimit, recapTokenLimit } from '@/services/recaps/generate';
import { createRecapJobs } from '@/services/recaps/jobs';

type Store = Parameters<typeof createRecapJobs>[0]['store'];
const jobs = new WeakMap<Store['getSnapshot'], ReturnType<typeof createRecapJobs>>();

export function recapJobs(store: Store) {
  const existing = jobs.get(store.getSnapshot);
  if (existing) return existing;
  const runtime = createRecapJobs({
    store,
    isForeground: () => AppState.currentState === 'active',
    async resolveProvider(session) {
      if (!session.connection)
        return {
          ok: false,
          error: {
            code: 'credential_unavailable',
            message: 'The original connection is unavailable.',
          },
        };
      const configured = await getConfiguredProvider(session.connection, nativeFetch, {
        maxTokens: recapTokenLimit,
        maxCharacters: recapReplyLimit,
      });
      return configured.ok ? { ok: true, value: configured.value.provider } : configured;
    },
  });
  jobs.set(store.getSnapshot, runtime);
  return runtime;
}

export function bindRecapForeground(store: PreviewStore) {
  if (!store.localStorage) return;
  const runtime = recapJobs(store);
  const listener = AppState.addEventListener('change', (state) => {
    if (state === 'active') runtime.expireSources();
    else runtime.cancel();
  });
  return () => {
    listener.remove();
    runtime.purge();
  };
}
