import type { Result } from '@/domain/contracts';
import type { PreviewStore } from '@/preview/model';

type ResetStore = Pick<PreviewStore, 'getSnapshot' | 'finishReset'>;
const attempts = new WeakMap<ResetStore['getSnapshot'], Promise<Result<void>>>();

export function resumeLocalReset(
  store: ResetStore,
  clearConnection: () => Promise<Result<void>>,
  clearReminders: () => Promise<boolean>,
): Promise<Result<void>> {
  const existing = attempts.get(store.getSnapshot);
  if (existing) return existing;
  if (!store.getSnapshot().resetPending) return Promise.resolve({ ok: true, value: undefined });
  const attempt = (async (): Promise<Result<void>> => {
    try {
      const [connection, reminders] = await Promise.allSettled([
        clearConnection(),
        clearReminders(),
      ]);
      if (connection.status === 'fulfilled' && !connection.value.ok) return connection.value;
      if (connection.status === 'fulfilled' && reminders.status === 'fulfilled' && reminders.value)
        return store.finishReset();
    } catch {
      // Keep the durable marker for another attempt.
    }
    return {
      ok: false,
      error: {
        code: 'storage_unavailable',
        message: 'Could not finish clearing device data. Unlock this iPhone and try again.',
      },
    };
  })();
  attempts.set(store.getSnapshot, attempt);
  void attempt.then(() => attempts.delete(store.getSnapshot));
  return attempt;
}
