import { router } from 'expo-router';
import { usePreview } from '@/preview/store';
import { AppText, Screen } from '@/ui/primitives';
import { Group, ListRow } from '@/ui/repartee';
export default function ArchivedAgents() {
  const { agents } = usePreview();
  const archived = agents.filter((item) => item.archived);
  return (
    <Screen>
      <AppText kind="title">Archived agents</AppText>
      {archived.length ? (
        <Group>
          {archived.map((agent, index) => (
            <ListRow
              key={agent.id}
              label={agent.brief.name}
              value={agent.brief.knowledge_area}
              last={index === archived.length - 1}
              onPress={() =>
                router.push({ pathname: '/agents/[agentId]', params: { agentId: agent.id } })
              }
            />
          ))}
        </Group>
      ) : (
        <AppText muted>No archived agents. Your active agents are on the home screen.</AppText>
      )}
    </Screen>
  );
}
