import { router, useLocalSearchParams } from 'expo-router';
import { usePreview } from '@/preview/store';
import { SessionList } from '@/features/conversations/session-list';
import { AppText, Button, Screen, Stack } from '@/ui/primitives';
import { MissingRecord } from '@/ui/repartee';
export default function AgentConversations() {
  const { agentId } = useLocalSearchParams<{ agentId: string }>();
  const { agents } = usePreview();
  const agent = agents.find((item) => item.id === agentId);
  return (
    <Screen>
      {agent ? (
        <>
          <AppText kind="caption" muted>
            {agent.brief.name}
          </AppText>
          <AppText kind="title">Conversations</AppText>
          <SessionList
            agentId={agent.id}
            emptyState={
              <Stack style={{ paddingVertical: 64, gap: 16 }}>
                <AppText kind="heading">Your conversations will collect here.</AppText>
                <AppText muted>Each one gets a short recap you can come back to.</AppText>
                {!agent.archived && (
                  <Button
                    label="Start first conversation"
                    onPress={() =>
                      router.push({
                        pathname: '/agents/[agentId]/setup',
                        params: { agentId: agent.id, start: '1' },
                      })
                    }
                  />
                )}
              </Stack>
            }
          />
        </>
      ) : (
        <MissingRecord />
      )}
    </Screen>
  );
}
