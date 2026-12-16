import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Linking } from 'react-native';
import type { Session } from '@/domain/contracts';
import { usePreview } from '@/preview/store';
import { getEndpointIdentity } from '@/services/inference/configured-provider';
import { practiceUserTurnLimit } from '@/services/practice/controller';
import { practiceLimitReached } from '@/services/practice/limits';
import type { VoiceBridge } from '@/services/voice/contracts';
import { configuredVoice } from '@/services/voice/configured';
import { recognitionPermissions, voiceReadiness } from '@/services/voice/readiness';
import { Action } from '@/ui/editorial';
import { PageHeader, MissingRecord, Symbol } from '@/ui/repartee';
import { ConversationStage } from './conversation-stage';
import { AppText, Notice, Screen } from '@/ui/primitives';
import {
  closePracticeWithRecap,
  openPracticeRuntime,
  readPracticeInstructions,
  sessionSeconds,
} from './practice-runtime';

type Controller = Extract<ReturnType<typeof openPracticeRuntime>, { ok: true }>['value'];

function history(id: Session['id']) {
  router.replace({ pathname: '/sessions/[sessionId]/recap', params: { sessionId: id } });
}
const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function LivePractice({ sessionId }: { sessionId: string }) {
  const { activeSession, sessions } = usePreview();
  const session = activeSession?.id === sessionId ? activeSession : null;
  const saved = sessions.find((item) => item.id === sessionId);
  const voice = configuredVoice;
  if (session && (session.status === 'active' || session.status === 'paused') && voice)
    return <PracticeGate key={session.id} session={session} voice={voice} />;

  return (
    <>
      <PageHeader back={goBack} />
      <Screen>
        {saved ? (
          <>
            <Symbol name="checkmark-circle-outline" size={34} />
            <AppText kind="title">This conversation has ended.</AppText>
            <AppText muted>
              It was saved when the conversation ended. The microphone is off.
            </AppText>
            <Action label="See recap" onPress={() => history(saved.id)} />
            <Action
              label="Start a new conversation"
              variant="white"
              onPress={() =>
                router.replace({
                  pathname: '/agents/[agentId]/setup',
                  params: { agentId: saved.agent_id },
                })
              }
            />
          </>
        ) : (
          <MissingRecord />
        )}
      </Screen>
    </>
  );
}

function PracticeGate({ session, voice }: { session: Session; voice: VoiceBridge }) {
  const store = usePreview();
  const [runtime] = useState(() => openPracticeRuntime(session, voice, store));
  if (runtime.ok)
    return <PracticeControls session={session} controller={runtime.value} voice={voice} />;
  return (
    <>
      <PageHeader back={goBack} />
      <Screen>
        <Notice title="Practice session unavailable">{runtime.error.message}</Notice>
        <Action
          label="End session"
          onPress={() => {
            const result = store.interruptSession(session.id);
            if (result.ok) history(session.id);
          }}
        />
      </Screen>
    </>
  );
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const phaseLabels = {
  idle: 'Ready',
  starting: 'Starting audio',
  listening: 'Listening',
  finishing: 'Finishing speech',
  responding: 'Getting a reply',
  speaking: 'Partner speaking',
  stopping: 'Stopping audio',
};

function PracticeControls({
  session,
  controller,
  voice,
}: {
  session: Session;
  controller: Controller;
  voice: VoiceBridge;
}) {
  const {
    activeSince,
    subscribe,
    getSnapshot,
    briefForSession,
    practiceContext,
    pauseSession,
    resumePractice,
    endSession,
    interruptSession,
    expirePracticeSession,
    updateRecap,
    retainedPracticeTurns,
  } = usePreview();
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState('');
  const [resuming, setResuming] = useState(false);
  const [ending, setEnding] = useState(false);
  const active = useRef(false);
  const resumeAttempt = useRef<AbortController | null>(null);
  const endPending = useRef(false);
  const navigation = useNavigation();
  const id = session.id;
  const paused = session.status === 'paused';
  const seconds = sessionSeconds(session, activeSince, now);
  const maxTurns = (session.finalized_user_turn_count ?? 0) >= practiceUserTurnLimit;
  const brief = briefForSession(session);

  const cancelResume = useCallback(() => {
    if (!resumeAttempt.current) return;
    resumeAttempt.current.abort();
    resumeAttempt.current = null;
    setResuming(false);
  }, []);

  const finishSession = useCallback(
    async (expired = false) => {
      if (endPending.current) return;
      endPending.current = true;
      cancelResume();
      setEnding(true);
      const interrupted = controller.getSnapshot().recoveryRequired;
      try {
        const result = await closePracticeWithRecap(
          id,
          { subscribe, getSnapshot, updateRecap, retainedPracticeTurns },
          (partial) => {
            if (expired) return expirePracticeSession(partial);
            const finished = interrupted ? interruptSession(id) : endSession(id, partial);
            return finished.ok ? { ok: true, value: true } : finished;
          },
          { generate: expired || !interrupted, expired },
        );
        if (!result.ok) {
          if (active.current) setError(result.error.message);
        } else if (result.value && navigation.isFocused()) history(id);
      } finally {
        endPending.current = false;
        if (active.current) setEnding(false);
      }
    },
    [
      cancelResume,
      controller,
      endSession,
      expirePracticeSession,
      getSnapshot,
      id,
      interruptSession,
      navigation,
      retainedPracticeTurns,
      subscribe,
      updateRecap,
    ],
  );

  useFocusEffect(
    useCallback(() => {
      active.current = true;
      const disconnect = controller.connect();
      const pause = () => {
        cancelResume();
        void controller.stop();
        const result = pauseSession(id, true);
        if (!result.ok && active.current) setError(result.error.message);
      };
      if (AppState.currentState === 'active') void controller.open();
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          setNow(Date.now());
        } else if (controller.hasConversationAudio()) {
          cancelResume();
        } else {
          pause();
        }
      });
      return () => {
        active.current = false;
        listener.remove();
        pause();
        disconnect();
      };
    }, [cancelResume, controller, id, pauseSession]),
  );

  useEffect(() => {
    const interval = setInterval(() => {
      if (!active.current || controller.getSnapshot().closing) return;
      const time = Date.now();
      if (AppState.currentState === 'active') setNow(time);
      const snapshot = getSnapshot();
      const current = snapshot.activeSession;
      if (current?.id !== id || (current.status !== 'active' && current.status !== 'paused'))
        return;
      const seconds = sessionSeconds(current, snapshot.activeSince, time);
      if (!practiceLimitReached(current, seconds, time)) return;
      void finishSession(true);
    }, 500);
    return () => clearInterval(interval);
  }, [controller, finishSession, id, getSnapshot]);

  async function togglePause() {
    if (endPending.current || controller.getSnapshot().closing) return;
    if (!paused) {
      void controller.stop();
      const result = pauseSession(id, true);
      setError(result.ok ? '' : result.error.message);
      return;
    }
    if (resumeAttempt.current || endPending.current || AppState.currentState !== 'active') return;
    const attempt = new AbortController();
    resumeAttempt.current = attempt;
    setResuming(true);
    setError('');
    try {
      const [capabilities, identity] = await Promise.all([
        voice.capabilities().catch(() => null),
        getEndpointIdentity(),
        controller.waitForAudioStop(),
      ]);
      if (attempt.signal.aborted || !active.current || AppState.currentState !== 'active') return;
      const current = getSnapshot().activeSession;
      if (current?.id !== id || current.status !== 'paused') return;
      if (!identity.ok) {
        controller.resumeFailed(
          identity.error.message,
          identity.error.code === 'managed_account_required' ? 'signIn' : 'connection',
        );
        return;
      }
      const voiceIssue = voiceReadiness(capabilities);
      if (voiceIssue) {
        controller.resumeFailed(
          voiceIssue,
          capabilities && recognitionPermissions(capabilities).some((item) => item !== 'granted')
            ? 'microphone'
            : undefined,
        );
        return;
      }
      if (
        !identity.value ||
        identity.value.destination !== session.connection?.destination ||
        identity.value.modelId !== session.connection.modelId
      ) {
        controller.resumeFailed(
          'This session uses its original endpoint and model. Restore that connection or end the session.',
          'connection',
        );
        return;
      }
      const context = readPracticeInstructions(current, { practiceContext });
      if (!context.ok) {
        controller.resumeFailed(context.error.message);
        return;
      }
      const result = resumePractice(id);
      if (result.ok) {
        const retry = controller.getSnapshot().retryAvailable;
        controller.resumeWith(context.value);
        if (retry) void controller.retryReply();
        else if (!controller.getSnapshot().muted && !maxTurns) void controller.listen();
      } else if (result.error.code === 'source_lost') await finishSession(true);
      else if (result.error.code === 'interaction_busy') setError(result.error.message);
      else controller.resumeFailed(result.error.message);
    } finally {
      if (resumeAttempt.current === attempt) {
        resumeAttempt.current = null;
        if (active.current) setResuming(false);
      }
    }
  }

  async function fixMicrophone() {
    if (AppState.currentState !== 'active') return;
    try {
      const capabilities = await voice.capabilities();
      if (!active.current || endPending.current) return;
      const permissions = recognitionPermissions(capabilities);
      if (
        permissions.includes('undetermined') &&
        permissions.every((item) => item === 'granted' || item === 'undetermined')
      ) {
        const updated = await voice.requestPermissions();
        if (!active.current || endPending.current) return;
        if (recognitionPermissions(updated).every((item) => item === 'granted')) {
          setError('Microphone access is ready. Resume when you’re ready to continue.');
          return;
        }
      }
      await Linking.openSettings();
    } catch {
      if (active.current) setError('Open Dialent in iOS Settings to manage permissions.');
    }
  }

  const listening = state.phase === 'listening';
  const automaticTurns = typeof voice.startConversationCapture === 'function';
  const canInterrupt = state.phase === 'responding' || state.phase === 'speaking';
  const primaryDisabled =
    ending ||
    state.closing !== null ||
    resuming ||
    (!paused &&
      (state.recoveryRequired ||
        state.muted ||
        (!listening && maxTurns) ||
        (!listening && !canInterrupt && state.phase !== 'idle')));
  const status = paused
    ? 'Paused · audio off · timer stopped'
    : state.muted
      ? 'Microphone muted'
      : state.phase === 'speaking'
        ? 'Partner speaking'
        : listening
          ? automaticTurns
            ? 'Listening · sends after a 1.5s pause'
            : 'Your turn · listening'
          : phaseLabels[state.phase];
  const liveTurn = state.reply
    ? {
        sequence: state.reply.sequence,
        role: 'assistant' as const,
        text: state.reply.text,
        spokenOffset: state.reply.offset,
        visual: state.reply.visual,
      }
    : state.caption && !state.caption.final && state.caption.text
      ? {
          sequence: (state.turns.at(-1)?.sequence ?? 0) + 1,
          role: 'user' as const,
          text: state.caption.text,
        }
      : undefined;
  const recoveryActions = {
    credits: { label: 'Refill credits', onPress: () => router.push('/settings/services') },
    signIn: { label: 'Sign in again', onPress: () => router.push('/settings/services') },
    connection: { label: 'Review AI connection', onPress: () => router.push('/connection') },
    microphone: {
      label: 'Fix microphone access',
      onPress: () => void fixMicrophone(),
    },
  };
  const recovery =
    paused && !ending && !resuming && state.recoveryAction
      ? recoveryActions[state.recoveryAction]
      : undefined;
  return (
    <ConversationStage
      name={brief?.name ?? 'Conversation'}
      clock={`${session.intention[0]!.toUpperCase() + session.intention.slice(1)} · ${clock(seconds)} of ${clock(session.target_minutes * 60)}`}
      status={status}
      speaking={state.phase === 'speaking'}
      paused={paused}
      muted={state.muted}
      liveTurn={liveTurn}
      emptyText={
        listening
          ? 'Go ahead, I’m listening.'
          : state.phase === 'idle'
            ? 'Tap to speak when you’re ready.'
            : undefined
      }
      turnVisuals={state.turnVisuals}
      primaryLabel={
        paused
          ? state.retryAvailable
            ? 'Retry reply'
            : 'Resume'
          : listening
            ? 'Send now'
            : canInterrupt
              ? 'Interrupt'
              : 'Speak'
      }
      primaryIcon={paused ? 'play' : listening ? 'arrow-up' : 'mic'}
      primaryDisabled={primaryDisabled}
      onPrimary={() => {
        if (paused) void togglePause();
        else void (listening ? controller.finish() : controller.listen());
      }}
      onMute={() => {
        controller.toggleMute();
        const current = controller.getSnapshot();
        if (
          !current.muted &&
          !paused &&
          !ending &&
          !maxTurns &&
          ['idle', 'stopping'].includes(current.phase)
        ) {
          void controller.waitForAudioStop().then(() => {
            if (active.current) void controller.listen();
          });
        }
      }}
      onPause={() => void togglePause()}
      pauseDisabled={resuming}
      onAskEnd={() => {
        if (!paused) {
          void controller.stop();
          const result = pauseSession(id, true);
          if (!result.ok) setError(result.error.message);
        }
      }}
      onEnd={() => void finishSession(state.closing === 'expiry')}
      ending={ending}
      turns={state.turns}
      hasUserSpeech={state.turns.some((turn) => turn.role === 'user')}
      recovery={recovery}
    >
      {seconds >= session.target_minutes * 60 && (
        <AppText kind="caption" muted>
          Target reached. Wrap up whenever you’re ready.
        </AppText>
      )}
      {maxTurns && (
        <AppText kind="caption" muted>
          Turn limit reached. End this conversation to continue in a new one.
        </AppText>
      )}
      {Boolean(error || state.error) && (
        <Notice title={state.closing ? 'Could not save conversation' : 'Conversation update'}>
          {error || state.error}
        </Notice>
      )}
      {state.unsavedSpeech && (
        <AppText kind="caption" muted>
          Unfinished speech was left out of the conversation.
        </AppText>
      )}
    </ConversationStage>
  );
}
