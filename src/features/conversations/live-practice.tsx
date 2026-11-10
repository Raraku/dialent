import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Session } from '@/domain/contracts';
import { usePreview } from '@/preview/store';
import { getEndpointIdentity } from '@/services/inference/configured-provider';
import { practiceUserTurnLimit } from '@/services/practice/controller';
import { practiceLimitReached } from '@/services/practice/limits';
import type { VoiceBridge } from '@/services/voice/contracts';
import { voiceBridge } from '@/services/voice/native';
import { voiceReadiness } from '@/services/voice/readiness';
import { Action, Masthead, Paper, Pill, editorialStyles as layout } from '@/ui/editorial';
import { AppText, Notice, Screen, Stack } from '@/ui/primitives';
import { useTheme } from '@/ui/theme';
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
  const voice = voiceBridge;
  if (session && (session.status === 'active' || session.status === 'paused') && voice)
    return <PracticeGate key={session.id} session={session} voice={voice} />;

  return (
    <>
      <Masthead title="Spoken practice" onBack={goBack} />
      <Screen>
        <Notice title={saved ? 'This session has ended' : 'Practice session unavailable'}>
          {saved
            ? 'Open the saved session to see its history.'
            : 'Start a new conversation from an available agent.'}
        </Notice>
        <Action
          label={saved ? 'View saved session' : 'Return to Agents'}
          onPress={() => (saved ? history(saved.id) : router.replace('/'))}
        />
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
      <Masthead title="Spoken practice" onBack={goBack} />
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
// The fixed controls must leave space for the status and scrolling captions.
const dockFontSizeLimit = 2;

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
  const { colors } = useTheme();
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
        if (state !== 'active') pause();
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
      setNow(time);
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
      const voiceIssue = voiceReadiness(capabilities);
      if (voiceIssue) {
        controller.resumeFailed(voiceIssue);
        return;
      }
      if (!identity.ok) {
        controller.resumeFailed(identity.error.message);
        return;
      }
      if (
        !identity.value ||
        identity.value.destination !== session.connection?.destination ||
        identity.value.modelId !== session.connection.modelId
      ) {
        controller.resumeFailed(
          'This session uses its original endpoint and model. Restore that connection or end the session.',
        );
        return;
      }
      const context = readPracticeInstructions(current, { practiceContext });
      if (!context.ok) {
        controller.resumeFailed(context.error.message);
        return;
      }
      const result = resumePractice(id);
      if (result.ok) controller.resumeWith(context.value);
      else if (result.error.code === 'source_lost') await finishSession(true);
      else if (result.error.code === 'interaction_busy') setError(result.error.message);
      else controller.resumeFailed(result.error.message);
    } finally {
      if (resumeAttempt.current === attempt) {
        resumeAttempt.current = null;
        if (active.current) setResuming(false);
      }
    }
  }

  const listening = state.phase === 'listening';
  const canInterrupt = state.phase === 'responding' || state.phase === 'speaking';
  const audioChanging = ['starting', 'finishing', 'stopping'].includes(state.phase);
  const microphone = audioChanging
    ? null
    : state.muted
      ? 'Microphone muted'
      : listening && !paused
        ? 'Microphone on'
        : 'Microphone off';
  const partialSpeech = state.caption && !state.caption.final ? state.caption.text : null;
  const playbackCaption = state.reply?.text.slice(0, state.reply.offset);
  const speakLabel = listening ? 'Finish speaking' : canInterrupt ? 'Interrupt and speak' : 'Speak';
  const turnDisabled =
    ending ||
    state.closing !== null ||
    paused ||
    state.recoveryRequired ||
    state.muted ||
    (!listening && maxTurns) ||
    (!listening && !canInterrupt && state.phase !== 'idle');
  const footer = (
    <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.canvas }}>
      <Stack style={styles.dock}>
        <Action
          label={speakLabel}
          icon="microphone-outline"
          maxFontSizeMultiplier={dockFontSizeLimit}
          disabled={turnDisabled}
          onPress={() => void (listening ? controller.finish() : controller.listen())}
        />
        <View style={[layout.spread, styles.actions]}>
          {canInterrupt && !ending && !state.closing && (
            <Action
              label="Stop reply"
              accessibilityLabel="Stop current reply"
              maxFontSizeMultiplier={dockFontSizeLimit}
              small
              variant="soft"
              onPress={() => void controller.stop()}
            />
          )}
          <Action
            label={state.muted ? 'Unmute' : 'Mute'}
            maxFontSizeMultiplier={dockFontSizeLimit}
            disabled={ending || state.closing !== null}
            small
            variant="soft"
            onPress={controller.toggleMute}
          />
          <Action
            label={paused ? 'Resume' : 'Pause'}
            maxFontSizeMultiplier={dockFontSizeLimit}
            disabled={resuming || ending || state.closing !== null}
            small
            variant="soft"
            onPress={() => void togglePause()}
          />
          <Action
            label={ending ? 'Ending…' : state.closing ? 'Retry saving session' : 'End'}
            maxFontSizeMultiplier={dockFontSizeLimit}
            disabled={ending}
            small
            variant="danger"
            onPress={() => void finishSession(state.closing === 'expiry')}
          />
        </View>
      </Stack>
    </SafeAreaView>
  );

  return (
    <>
      <Masthead title="Spoken practice" onBack={goBack} />
      <Screen footer={footer}>
        <Paper>
          <AppText kind="label" accessibilityRole="header">
            {paused ? 'Paused' : phaseLabels[state.phase]}
          </AppText>
          {microphone && (
            <AppText kind="caption" muted>
              {microphone}
            </AppText>
          )}
          {partialSpeech && (
            <Stack style={layout.micro}>
              <AppText kind="caption" muted>
                You · Partial speech
              </AppText>
              <AppText>{partialSpeech}</AppText>
            </Stack>
          )}
          {playbackCaption && <AppText>{playbackCaption}</AppText>}
        </Paper>
        <View style={[layout.spread, styles.actions]}>
          <Pill label={session.intention} />
          <Pill label={`${clock(seconds)} / ${clock(session.target_minutes * 60)}`} />
        </View>
        <AppText kind="title">{brief?.name ?? 'Practice conversation'}</AppText>
        <AppText muted>{session.focus}</AppText>
        <AppText kind="caption" muted>
          {session.save_transcript ? 'Finalized text is saved' : 'Transcript off'} · Audio is never
          saved
        </AppText>
        {seconds >= session.target_minutes * 60 && (
          <AppText muted>Target reached. You can wrap up whenever you’re ready.</AppText>
        )}
        {maxTurns && (
          <AppText muted>Turn limit reached. End this session to continue in a new one.</AppText>
        )}
        {Boolean(error || state.error) && (
          <Notice title={error && state.closing ? 'Could not save session' : 'Practice update'}>
            {error || state.error}
          </Notice>
        )}
        {state.unsavedSpeech && (
          <Notice title="Unfinished speech">That speech was left out of the conversation.</Notice>
        )}
        {state.turns.slice(-12).map((turn) => (
          <Paper key={turn.sequence}>
            <AppText kind="eyebrow" muted>
              {turn.role === 'user' ? 'You' : 'Partner'}
              {turn.delivery === 'interrupted' ? ' · Interrupted' : ''}
            </AppText>
            <AppText>{turn.text}</AppText>
          </Paper>
        ))}
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexWrap: 'wrap', gap: 6 },
  dock: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
});
