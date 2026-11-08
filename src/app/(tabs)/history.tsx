import { SessionCard } from '@/features/conversations/components';
import { router } from 'expo-router';
import { usePreview } from '@/preview/store';
import { AppText, EmptyState, PreviewNotice, Screen, Stack } from '@/ui/primitives';

export default function HistoryScreen() {
  const { sessions, agents, briefForSession } = usePreview();
  return (
    <Screen>
      <PreviewNotice />
      <Stack>
        <AppText kind="title">Conversations to{`\n`}come back to.</AppText>
        <AppText muted>
          Your recaps keep the useful ideas close, even when a full transcript isn&apos;t saved.
        </AppText>
      </Stack>
      {sessions.length === 0 && (
        <EmptyState
          title="Your conversations will live here"
          detail="Start with an agent and a subject you'd like to explore."
        />
      )}
      {sessions.map((session) => (
        <SessionCard
          key={session.id}
          session={session}
          agentName={
            briefForSession(session)?.name ??
            agents.find((agent) => agent.id === session.agent_id)?.brief.name ??
            'Conversation'
          }
          onPress={() =>
            router.push({
              pathname: '/sessions/[sessionId]/recap',
              params: { sessionId: session.id },
            })
          }
        />
      ))}
    </Screen>
  );
}
