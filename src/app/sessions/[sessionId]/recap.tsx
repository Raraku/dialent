import { RecapSection } from '@/features/conversations/components';
import { router, useLocalSearchParams } from 'expo-router';
import { usePreview } from '@/preview/store';
import {
  AppText,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  PreviewNotice,
  Screen,
} from '@/ui/primitives';

export default function RecapScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { sessions, activeSession, agents, briefForSession } = usePreview();
  const session =
    sessions.find((item) => item.id === sessionId) ??
    (activeSession?.id === sessionId ? activeSession : null);
  const agent = agents.find((item) => item.id === session?.agent_id);
  if (!session || !agent)
    return (
      <Screen>
        <ErrorState
          title="Conversation not found"
          detail="This conversation isn't available in the current preview."
          onRetry={() => router.replace('/history')}
        />
      </Screen>
    );
  const recap = session.recap;
  return (
    <Screen>
      <PreviewNotice />
      <Chip label={briefForSession(session)?.name ?? agent.brief.name} />
      <AppText kind="title">A few ideas{`\n`}to take with you.</AppText>
      {!recap ? (
        <EmptyState
          title="No recap in this preview"
          detail="No speech or AI inference took place. You can explore an authored sample recap instead."
          action={{
            label: 'View sample recap',
            onPress: () =>
              router.replace({
                pathname: '/sessions/[sessionId]/recap',
                params: { sessionId: 'session-indexes' },
              }),
          }}
        />
      ) : (
        <>
          <RecapSection title="What we covered" items={recap.covered} icon="layers-outline" />
          <RecapSection title="Useful takeaways" items={recap.takeaways} icon="sparkles-outline" />
          <RecapSection
            title="Questions to revisit"
            items={recap.revisit_questions}
            icon="help-circle-outline"
          />
          <RecapSection
            title="A possible next conversation"
            items={[recap.next_conversation]}
            icon="arrow-forward-outline"
          />
          <AppText kind="caption" muted>
            This sample summary has no saved full transcript. No transcript links or exact
            quotations are retained.
          </AppText>
        </>
      )}
      <Button
        label="Return to agent"
        onPress={() =>
          router.dismissTo({ pathname: '/agents/[agentId]', params: { agentId: agent.id } })
        }
      />
    </Screen>
  );
}
