import {
  ConversationStatus,
  ConversationControls,
  TranscriptPanel,
} from '@/features/conversations/components';
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { usePreview } from '@/preview/store';
import { AppText, Card, Chip, ErrorState, PreviewNotice, Screen } from '@/ui/primitives';

export default function ConversationScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { activeSession, agents, pauseSession, endSession } = usePreview();
  const [muted, setMuted] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const session = activeSession?.id === sessionId ? activeSession : null;
  const agent = agents.find((item) => item.id === session?.agent_id);
  if (!session || !agent)
    return (
      <Screen>
        <ErrorState
          title="Preview session unavailable"
          detail="Preview sessions reset when the app reloads. Start again from your agent."
          onRetry={() => router.replace('/')}
        />
      </Screen>
    );
  const paused = session.status === 'paused';
  return (
    <Screen>
      <PreviewNotice />
      <Chip label={`${session.intention} · ${session.target_minutes} minutes`} />
      <AppText kind="title">{agent.brief.name}</AppText>
      <AppText muted>{session.focus}</AppText>
      <AppText kind="caption" muted>
        Transcript choice: {session.save_transcript ? 'On' : 'Off'} · Preview only
      </AppText>
      <Card>
        <AppText kind="eyebrow" muted>
          {paused ? 'Preview paused' : interrupted ? 'Your turn · Preview' : 'Example opening'}
        </AppText>
        <AppText kind="heading">{agent.brief.first_conversation.opening_question}</AppText>
        <AppText muted>Live speech will be connected after the iPhone feasibility work.</AppText>
      </Card>
      <ConversationStatus paused={paused} muted={muted} />
      <TranscriptPanel opening={agent.brief.first_conversation.opening_question} />
      <ConversationControls
        paused={paused}
        muted={muted}
        onPause={() => pauseSession(session.id, !paused)}
        onMute={() => setMuted(!muted)}
        onInterrupt={() => setInterrupted(true)}
        onEnd={() => {
          endSession(session.id);
          router.replace({ pathname: '/sessions/[sessionId]/recap', params: { sessionId } });
        }}
      />
    </Screen>
  );
}
