import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AppState } from 'react-native';
import { indexDialogue } from '@/fixtures/data';
import { fixturePracticeVisuals } from '@/fixtures/practice-visuals';
import { LivePractice } from '@/features/conversations/live-practice';
import { ConversationStage } from '@/features/conversations/conversation-stage';
import { usePreview } from '@/preview/store';
import { AppText, Button, Screen } from '@/ui/primitives';
import { MissingRecord, PageHeader } from '@/ui/repartee';
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
export default function ConversationScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { localStorage } = usePreview();
  return localStorage ? (
    <LivePractice sessionId={sessionId} />
  ) : (
    <PreviewConversation sessionId={sessionId} />
  );
}
function PreviewConversation({ sessionId }: { sessionId: string }) {
  const store = usePreview();
  const { activeSession, activeSince, agents, pauseSession, endSession } = store;
  const [muted, setMuted] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [now, setNow] = useState(Date.now);
  const session = activeSession?.id === sessionId ? activeSession : null;
  const saved = store.sessions.find((item) => item.id === sessionId);
  const agent = agents.find((item) => item.id === (session ?? saved)?.agent_id);
  const id = session?.id;
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      const subscription = AppState.addEventListener('change', (state) => {
        if (state !== 'active') pauseSession(id, true);
      });
      return () => {
        subscription.remove();
        pauseSession(id, true);
      };
    }, [id, pauseSession]),
  );
  useEffect(() => {
    if (activeSince === null) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [activeSince]);
  if (!session || !agent || !['active', 'paused'].includes(session.status))
    return (
      <>
        <PageHeader back={() => router.replace('/')} />
        <Screen>
          {saved && agent ? (
            <>
              <AppText kind="title">This conversation has ended.</AppText>
              <AppText muted>
                The microphone is off. Your conversation is in this agent’s history.
              </AppText>
              <Button
                label="See recap"
                onPress={() =>
                  router.replace({
                    pathname: '/sessions/[sessionId]/recap',
                    params: { sessionId: saved.id },
                  })
                }
              />
              <Button
                label="Start a new conversation"
                onPress={() =>
                  router.replace({
                    pathname: '/agents/[agentId]/setup',
                    params: { agentId: agent.id },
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
  const paused = session.status === 'paused';
  const seconds =
    session.active_seconds +
    (activeSince === null ? 0 : Math.max(0, Math.floor((now - activeSince) / 1000)));
  const partner =
    agent.id === 'agent-indexes'
      ? indexDialogue.partner
      : agent.brief.first_conversation.opening_question;
  return (
    <ConversationStage
      name={agent.brief.name}
      clock={`${session.intention[0]!.toUpperCase() + session.intention.slice(1)} · ${clock(seconds)} of ${clock(session.target_minutes * 60)}`}
      status={
        paused
          ? 'Paused · audio off · timer stopped'
          : muted
            ? 'Microphone muted · preview'
            : interrupted
              ? 'Your turn · preview only'
              : 'Sample reply · microphone off'
      }
      speaking={!paused && !interrupted}
      paused={paused}
      muted={muted}
      previous={
        interrupted
          ? { label: 'Partner', text: partner }
          : { label: 'You · example', text: indexDialogue.user }
      }
      mainLabel={interrupted ? 'You' : 'Partner'}
      mainText={
        interrupted ? 'Your words will appear here when speaking in the iPhone app.' : partner
      }
      visual={fixturePracticeVisuals[agent.id] ?? null}
      primaryIcon={paused ? 'play' : interrupted ? 'arrow-up' : 'mic'}
      primaryLabel={paused ? 'Resume' : interrupted ? 'Done speaking' : 'Interrupt'}
      primaryDisabled={false}
      onPrimary={() => {
        if (paused) {
          setNow(Date.now());
          pauseSession(session.id, false);
        } else setInterrupted((value) => !value);
      }}
      onMute={() => setMuted((value) => !value)}
      onPause={() => pauseSession(session.id, true)}
      onAskEnd={() => pauseSession(session.id, true)}
      onEnd={() => {
        const result = endSession(session.id);
        if (result.ok)
          router.replace({
            pathname: '/sessions/[sessionId]/recap',
            params: { sessionId: session.id },
          });
      }}
      turns={[{ sequence: 1, role: 'assistant', text: partner, delivery: 'spoken' }]}
      hasUserSpeech={false}
    />
  );
}
