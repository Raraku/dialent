import type { PracticeTurn, Result, Session, SessionId } from '@/domain/contracts';
import { recapStatus } from '@/domain/recap-status';
import type { PreviewStore } from '@/preview/model';
import { foregroundBusyMessage, reserveForeground } from '@/services/foreground';
import type { TextGenerationPort } from '@/services/ports';
import { generateRecap, selectRecapSource } from './generate';

export const recapSourceLifetimeMs = 5 * 60_000;

export type RecapStore = Pick<
  PreviewStore,
  'subscribe' | 'getSnapshot' | 'updateRecap' | 'retainedPracticeTurns'
>;
type Source = {
  turns: readonly PracticeTurn[];
  timer: ReturnType<typeof setTimeout>;
  expiresAt: number;
};
type Job = {
  id: SessionId;
  revision: number;
  controller: AbortController;
  release: () => void;
  detach: () => void;
};

type Options = {
  store: RecapStore;
  isForeground: () => boolean;
  resolveProvider: (session: Session) => Promise<Result<TextGenerationPort>>;
};

const success = { ok: true, value: undefined } as const;
const sourceLost = {
  ok: false,
  error: { code: 'source_lost', message: 'The source for this recap is unavailable.' },
} as const;
const cancelled = {
  ok: false,
  error: { code: 'cancelled', message: 'Recap request cancelled.' },
} as const;

export function createRecapJobs({ store, isForeground, resolveProvider }: Options) {
  const ephemeral = new Map<SessionId, Source>();
  let active: Job | null = null;
  let lastFailure: { id: SessionId; message: string } | undefined;

  const sessionFor = (id: SessionId) => store.getSnapshot().sessions.find((item) => item.id === id);
  const revisionOf = (session: Session) => session.source_revision ?? 0;

  function drop(id: SessionId) {
    const source = ephemeral.get(id);
    if (source) clearTimeout(source.timer);
    ephemeral.delete(id);
    if (lastFailure?.id === id) lastFailure = undefined;
  }

  function sourceAvailable(session: Session) {
    if (session.transcript_deleted) return false;
    const source = ephemeral.get(session.id);
    return session.save_transcript || Boolean(source && source.expiresAt > Date.now());
  }

  function clearJob(job: Job) {
    if (active === job) active = null;
    job.detach();
    job.release();
  }

  function markFailed(job: Job, session: Session, message: string) {
    if (sourceAvailable(session)) {
      lastFailure = { id: job.id, message };
      return store.updateRecap(job.id, job.revision, 'failed_retryable');
    }
    return store.updateRecap(job.id, job.revision, 'unavailable_source_lost');
  }

  function cancel(id?: SessionId) {
    const job = active;
    if (!job || (id && id !== job.id)) return;
    job.controller.abort();
    clearJob(job);
    const session = sessionFor(job.id);
    if (session) markFailed(job, session, cancelled.error.message);
  }

  function discardSource(id: SessionId) {
    drop(id);
    if (active?.id === id) {
      cancel(id);
      return;
    }
    const session = sessionFor(id);
    if (session && !session.save_transcript && !session.recap && session.finalized_user_turn_count)
      store.updateRecap(id, revisionOf(session), 'unavailable_source_lost');
  }

  function forget(id: SessionId) {
    drop(id);
    cancel(id);
  }

  function offerSource(id: SessionId, turns: readonly PracticeTurn[]) {
    const session = sessionFor(id);
    if (
      !session?.connection ||
      session.recap ||
      session.transcript_deleted ||
      !session.finalized_user_turn_count
    )
      return;
    if (session.save_transcript) return;
    if (!turns.some((item) => item.role === 'user') || ephemeral.has(id)) return;
    const now = Date.now();
    const endedAt = session.ended_at ? Math.min(Date.parse(session.ended_at), now) : now;
    const expiresAt = endedAt + recapSourceLifetimeMs;
    if (expiresAt <= now) return;
    const timer = setTimeout(() => discardSource(id), expiresAt - now);
    ephemeral.set(id, { turns: [...turns], timer, expiresAt });
    store.updateRecap(id, revisionOf(session), 'failed_retryable');
  }

  async function run(id: SessionId): Promise<Result<void>> {
    const session = sessionFor(id);
    if (!session?.connection || session.transcript_deleted || !session.finalized_user_turn_count)
      return sourceLost;
    if (session.recap) return success;
    const sourceRevision = revisionOf(session);
    const agentEpoch = () =>
      store.getSnapshot().agents.find((agent) => agent.id === session.agent_id)?.memory_epoch;
    const epoch = agentEpoch();
    if (epoch === undefined) return sourceLost;
    if (!sourceAvailable(session)) {
      discardSource(id);
      return sourceLost;
    }
    if (!isForeground())
      return {
        ok: false,
        error: { code: 'cancelled', message: 'Keep Dialent open while generating a recap.' },
      };
    const practice = store.getSnapshot().activeSession;
    if (active || (practice && ['created', 'active', 'paused'].includes(practice.status)))
      return {
        ok: false,
        error: {
          code: 'interaction_busy',
          message: 'Finish the current conversation or recap before starting another recap.',
        },
      };
    const release = reserveForeground(cancel);
    if (!release)
      return {
        ok: false,
        error: { code: 'interaction_busy', message: foregroundBusyMessage },
      };
    const controller = new AbortController();
    const job: Job = { id, revision: sourceRevision, controller, release, detach: () => {} };
    active = job;
    if (lastFailure?.id === id) lastFailure = undefined;
    const pending = store.updateRecap(id, sourceRevision, 'pending');
    if (!pending.ok) {
      clearJob(job);
      return pending;
    }
    job.detach = store.subscribe(() => {
      const current = sessionFor(id);
      if (
        !current ||
        current.transcript_deleted ||
        revisionOf(current) !== sourceRevision ||
        store.getSnapshot().resetPending
      ) {
        forget(id);
      } else if (agentEpoch() !== epoch) {
        // A historical session can still be retried explicitly after a memory reset.
        cancel(id);
      }
    });
    const fail = (failure: Extract<Result<void>, { ok: false }>) => {
      if (active !== job) return cancelled;
      const stored = markFailed(job, session, failure.error.message);
      return stored.ok ? failure : stored;
    };
    try {
      const provider = await resolveProvider(session);
      if (active !== job || controller.signal.aborted || !isForeground()) return fail(cancelled);
      if (!provider.ok) return fail(provider);
      if (!sourceAvailable(session)) return fail(sourceLost);
      const raw = session.save_transcript
        ? store.retainedPracticeTurns(id)
        : { ok: true as const, value: ephemeral.get(id)?.turns ?? [] };
      if (!raw.ok) return fail(raw);
      const source = selectRecapSource(session, raw.value);
      if (!source) {
        drop(id);
        const stored = store.updateRecap(id, sourceRevision, 'unavailable_source_lost');
        return stored.ok ? sourceLost : stored;
      }
      const result = await generateRecap(provider.value, session, source, controller.signal);
      if (active !== job || controller.signal.aborted || !isForeground()) return fail(cancelled);
      if (!result.ok) return fail(result);
      if (!sourceAvailable(session)) return fail(sourceLost);
      const stored = store.updateRecap(id, sourceRevision, 'ready', result.value);
      if (!stored.ok) return fail(stored);
      drop(id);
      return stored;
    } catch {
      return fail({
        ok: false,
        error: { code: 'invalid_response', message: 'The recap could not be generated.' },
      });
    } finally {
      clearJob(job);
    }
  }

  return {
    run,
    failureMessage(id: SessionId) {
      return lastFailure?.id === id ? lastFailure.message : undefined;
    },
    offerSource,
    cancel,
    discardSource,
    forget,
    expireSources() {
      const now = Date.now();
      for (const [id, source] of ephemeral) if (source.expiresAt <= now) discardSource(id);
    },
    purge() {
      for (const id of ephemeral.keys()) drop(id);
      cancel();
      lastFailure = undefined;
    },
    state(session: Session) {
      const status = recapStatus(session);
      return status === 'failed_retryable' && !sourceAvailable(session)
        ? 'unavailable_source_lost'
        : status;
    },
  };
}
