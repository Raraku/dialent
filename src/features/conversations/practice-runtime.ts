import { nativeFetch } from '@/services/inference/native-fetch';
import { AppState } from 'react-native';
import type { Result, Session } from '@/domain/contracts';
import type { PreviewStore } from '@/preview/model';
import { preparePracticeProviders } from '@/services/inference/configured-provider';
import { practiceInstructions } from '@/services/practice/context';
import { createPracticeController } from '@/services/practice/controller';
import { practiceActiveLimit, practiceLifetimeLimit } from '@/services/practice/limits';
import type { RecapStore } from '@/services/recaps/jobs';
import type { VoiceBridge } from '@/services/voice/contracts';
import { recapJobs } from './recap-runtime';

type Controller = ReturnType<typeof createPracticeController>;
let current: { id: Session['id']; controller: Controller } | undefined;

export function sessionSeconds(session: Session, since: number | null, now: number) {
  return (
    session.active_seconds + (since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000)))
  );
}

export function readPracticeInstructions(
  session: Session,
  store: Pick<PreviewStore, 'practiceContext'>,
) {
  const context = store.practiceContext(session.id);
  return context.ok ? practiceInstructions(session, context.value) : context;
}

export function openPracticeRuntime(
  session: Session,
  voice: VoiceBridge,
  store: Pick<
    PreviewStore,
    | 'getSnapshot'
    | 'practiceContext'
    | 'recordPracticeTurn'
    | 'pauseSession'
    | 'rememberContext'
    | 'rememberWebContext'
  >,
): Result<Controller> {
  if (current?.id === session.id) return { ok: true, value: current.controller };
  const connection = session.connection;
  if (!connection)
    return {
      ok: false,
      error: { code: 'source_lost', message: 'This practice session has no saved connection.' },
    };
  const instructions = readPracticeInstructions(session, store);
  if (!instructions.ok) return instructions;
  void current?.controller.stop();
  const controller = createPracticeController({
    sessionId: session.id,
    instructions: instructions.value,
    voice,
    async prepareProviders() {
      const select = await preparePracticeProviders(connection, nativeFetch);
      return (allowWebTools) => {
        const configured = select(allowWebTools);
        return configured.ok ? { ok: true, value: configured.value.provider } : configured;
      };
    },
    screenVisible: () => AppState.currentState === 'active',
    canRun() {
      const { activeSession } = store.getSnapshot();
      return (
        (AppState.currentState === 'active' || Boolean(voice.startConversationAudio)) &&
        activeSession?.id === session.id &&
        activeSession.status === 'active'
      );
    },
    audioDuration() {
      const { activeSession, activeSince } = store.getSnapshot();
      const now = Date.now();
      return Math.min(
        practiceActiveLimit - sessionSeconds(activeSession ?? session, activeSince, now),
        (Date.parse(session.started_at) + practiceLifetimeLimit - now) / 1000,
      );
    },
    nearTarget() {
      const { activeSession, activeSince } = store.getSnapshot();
      return (
        activeSession?.id === session.id &&
        sessionSeconds(activeSession, activeSince, Date.now()) >= session.target_minutes * 60
      );
    },
    record: (turn) => store.recordPracticeTurn(session.id, turn),
    saveContext: (sequence, text) => store.rememberContext(session.id, sequence, text),
    saveWebContext: (sequence, blocks) => store.rememberWebContext(session.id, sequence, blocks),
    refreshInstructions: () => readPracticeInstructions(session, store),
    pause: () => store.pauseSession(session.id, true),
  });
  current = { id: session.id, controller };
  return { ok: true, value: controller };
}

export function releasePracticeRuntime(id?: Session['id']) {
  if (!current || (id && current.id !== id)) return;
  const stopped = current.controller.stop();
  current = undefined;
  return stopped;
}

export async function closePracticeWithRecap(
  id: Session['id'],
  store: RecapStore,
  close: (partial: boolean) => Result<boolean>,
  { generate = true, expired = false }: { generate?: boolean; expired?: boolean } = {},
): Promise<Result<boolean>> {
  const frozen = current?.id === id ? await current.controller.finishForRecap(expired) : null;
  const active = store.getSnapshot().activeSession;
  if (active?.id !== id || (active.status !== 'active' && active.status !== 'paused'))
    return { ok: true, value: false };
  const result = close(frozen?.partial ?? true);
  if (result.ok && result.value) {
    const jobs = recapJobs(store);
    if (frozen) jobs.offerSource(id, frozen.turns);
    releasePracticeRuntime(id);
    if (generate) void jobs.run(id);
  }
  return result;
}
