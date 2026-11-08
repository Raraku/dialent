import { router } from 'expo-router';
import { AgentCard } from '@/features/agents/components';
import { nextFocus } from '@/domain/continuity';
import { usePreview } from '@/preview/store';
import { AppText, Button, Card, Chip, PreviewNotice, Screen, Stack } from '@/ui/primitives';

export default function AgentsScreen() {
  const { agents, drafts, sessions } = usePreview();
  return (
    <Screen>
      <PreviewNotice />
      <Stack>
        <AppText kind="eyebrow" muted>
          A little conversation goes a long way
        </AppText>
        <AppText kind="title">Something you want{`\n`}to talk about?</AppText>
        <AppText muted>
          Create a partner around what you want to understand, keep fresh, or prepare to say.
        </AppText>
        <Button label="Create an agent" onPress={() => router.push('/create')} />
      </Stack>
      <Stack>
        <AppText kind="heading">Your agents</AppText>
        {agents.map((agent) => (
          <AgentCard
            key={agent.id}
            agent={agent}
            nextFocus={nextFocus(agent, sessions).focus}
            onPress={() =>
              router.push({ pathname: '/agents/[agentId]', params: { agentId: agent.id } })
            }
          />
        ))}
      </Stack>
      <Stack>
        <AppText kind="heading">Pick up a draft</AppText>
        {drafts.map((draft) => (
          <Card
            key={draft.id}
            label={`Resume draft: ${draft.opening_goal}`}
            onPress={() => router.push({ pathname: '/create', params: { draftId: draft.id } })}
          >
            <Chip label="Unfinished agent" />
            <AppText>{draft.opening_goal}</AppText>
            <AppText kind="caption" muted>
              Continue shaping your goal →
            </AppText>
          </Card>
        ))}
      </Stack>
    </Screen>
  );
}
