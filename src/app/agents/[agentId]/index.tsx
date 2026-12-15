import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { agentContextNotes, agentMemory, agentPreferences, nextFocus } from '@/domain/continuity';
import { earlierPathMemory, pathForAgent, type PathModule } from '@/domain/paths';
import { finishLocalRemoval } from '@/features/conversations/local-removal';
import { CarriedMemory, PathBack } from '@/features/paths/path-components';
import { usePreview } from '@/preview/store';
import { AppText, Button, Notice, Screen } from '@/ui/primitives';
import {
  BottomSheet,
  CircleButton,
  Group,
  ListRow,
  MissingRecord,
  NextConversation,
  PageHeader,
} from '@/ui/repartee';

export default function AgentDetailScreen() {
  const { agentId } = useLocalSearchParams<{ agentId: string }>();
  const store = usePreview();
  const { agents, paths, sessions, revisitSchedules } = store;
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState('');
  const agent = agents.find((item) => item.id === agentId);
  if (!agent)
    return (
      <>
        <PageHeader back={() => router.replace('/')} />
        <Screen>
          <MissingRecord />
        </Screen>
      </>
    );
  const entry = pathForAgent(paths, agent.id);
  const carried = entry ? earlierPathMemory(paths, agents, agent.id, sessions)[0] : undefined;
  const previous = sessions.filter((item) => item.agent_id === agent.id);
  const suggestion = nextFocus(agent, sessions);
  const latest = [...previous]
    .filter((item) => item.recap && item.memory_epoch === agent.memory_epoch)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
  const quote = latest?.recap?.takeaways[0];
  const memoryCount =
    agentMemory(agent, sessions).reduce(
      (count, item) => count + item.concepts.length + item.questions.length,
      0,
    ) +
    agentPreferences(agent, sessions).length +
    agentContextNotes(agent, sessions).length;
  const open = (page: 'conversations' | 'memory' | 'brief' | 'reminder') =>
    router.push({ pathname: `/agents/[agentId]/${page}`, params: { agentId: agent.id } });
  const setup = (direct = false) =>
    router.push({
      pathname: '/agents/[agentId]/setup',
      params: { agentId: agent.id, ...(direct ? { start: '1' } : {}) },
    });
  function archive() {
    if (!agent) return;
    const apply = () => {
      const result = store.setAgentArchived(agent.id, !agent.archived);
      setError(result.ok ? '' : result.error.message);
      setMenu(false);
    };
    if (agent.archived) apply();
    else
      Alert.alert(
        'Archive this agent?',
        'Hides it from home and stops reminders. Its brief, history and memory stay on this phone.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Archive', onPress: apply },
        ],
      );
  }
  function remove() {
    if (!agent) return;
    Alert.alert(
      'Delete this agent?',
      'Its brief, notes, conversations, recaps, memory and reminders will be removed from this phone. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete agent',
          style: 'destructive',
          onPress: () => {
            const result = store.deleteAgent(agent.id);
            if (!result.ok) {
              setError(result.error.message);
              return;
            }
            finishLocalRemoval(store, result.value);
            setMenu(false);
            if (entry && store.getSnapshot().paths.some(({ id }) => id === entry.path.id))
              router.dismissTo({ pathname: '/paths/[pathId]', params: { pathId: entry.path.id } });
            else router.dismissTo('/');
          },
        },
      ],
    );
  }
  const setModuleStatus = (status: PathModule['status']) => {
    if (!entry) return;
    const result = store.setPathModuleStatus(entry.path.id, entry.path.revision, agent.id, status);
    setError(result.ok ? '' : result.error.message);
    setMenu(false);
  };
  return (
    <>
      <PageHeader
        back={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        leading={entry ? <PathBack path={entry.path} /> : undefined}
        trailing={
          <CircleButton
            icon="ellipsis-horizontal"
            label="Agent options"
            onPress={() => setMenu(true)}
          />
        }
      />
      <Screen contentStyle={{ gap: 24 }}>
        <View style={{ gap: 8 }}>
          <AppText kind="caption" muted>
            {agent.archived ? 'Archived · ' : ''}
            {entry
              ? `Module ${entry.index + 1} of ${entry.path.modules.length}`
              : agent.brief.knowledge_area}
          </AppText>
          <AppText kind="title">{agent.brief.name}</AppText>
          <AppText muted style={{ fontSize: 16, lineHeight: 24 }}>
            {agent.brief.primary_objective}
          </AppText>
        </View>
        {agent.archived ? (
          <>
            <AppText muted>
              Hidden from home, with reminders off. History and memory are kept.
            </AppText>
            <Button label="Restore agent" onPress={archive} />
          </>
        ) : (
          <NextConversation
            label={previous.length ? 'Next conversation' : 'First conversation'}
            focus={suggestion.focus}
            minutes={entry?.module.minutes ?? 10}
            intention={
              agent.brief.default_intention[0]!.toUpperCase() +
              agent.brief.default_intention.slice(1)
            }
            onStart={() => setup(true)}
            onConfigure={() => setup()}
          />
        )}
        {carried && <CarriedMemory item={carried} />}
        {quote && latest && (
          <View style={{ gap: 8 }}>
            <AppText kind="caption" muted>
              From last time ·{' '}
              {new Date(latest.started_at).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              })}
            </AppText>
            <AppText kind="quote" style={{ fontSize: 18, lineHeight: 25 }}>
              “{quote}”
            </AppText>
          </View>
        )}
        <Group>
          <ListRow
            icon="chatbubbles-outline"
            label="Conversations"
            value={previous.length ? String(previous.length) : 'None yet'}
            onPress={() => open('conversations')}
          />
          <ListRow
            icon="bookmark-outline"
            label="What it remembers"
            value={
              carried
                ? 'Includes earlier modules'
                : memoryCount
                  ? `${memoryCount} notes`
                  : 'Nothing yet'
            }
            onPress={() => open('memory')}
          />
          {!agent.archived && (
            <ListRow
              icon="calendar-clear-outline"
              label="Revisit"
              value={
                revisitSchedules[agent.id]?.enabled
                  ? `Every ${revisitSchedules[agent.id]!.cadenceDays} days`
                  : 'Off'
              }
              onPress={() => open('reminder')}
            />
          )}
          <ListRow
            icon="document-text-outline"
            label="Brief & notes"
            onPress={() => open('brief')}
            last={agent.archived || Boolean(entry)}
          />
          {!entry && !agent.archived && (
            <ListRow
              icon="list-outline"
              label="Build a path"
              onPress={() =>
                router.push({
                  pathname: '/agents/[agentId]/build-path',
                  params: { agentId: agent.id },
                })
              }
              last
            />
          )}
        </Group>
        {Boolean(error) && <Notice title="Could not update agent">{error}</Notice>}
      </Screen>
      <BottomSheet label="agent options" visible={menu} onClose={() => setMenu(false)}>
        <AppText kind="heading">{agent.brief.name}</AppText>
        <Group>
          {!agent.archived && (
            <>
              {entry && (
                <>
                  <ListRow
                    label={
                      entry.module.status === 'done' ? 'Mark module as open' : 'Mark module done'
                    }
                    icon="checkmark-circle-outline"
                    onPress={() =>
                      setModuleStatus(entry.module.status === 'done' ? 'pending' : 'done')
                    }
                  />
                  {entry.module.status !== 'done' && (
                    <ListRow
                      label={
                        entry.module.status === 'skipped'
                          ? 'Restore module to path'
                          : 'Skip this module'
                      }
                      icon="play-skip-forward-outline"
                      onPress={() =>
                        setModuleStatus(entry.module.status === 'skipped' ? 'pending' : 'skipped')
                      }
                    />
                  )}
                </>
              )}
              <ListRow
                label={store.agentEdits[agent.id] ? 'Resume brief edit' : 'Edit brief'}
                icon="pencil-outline"
                onPress={() => {
                  setMenu(false);
                  router.push({
                    pathname: '/agents/[agentId]/brief',
                    params: { agentId: agent.id, edit: '1' },
                  });
                }}
              />
              <ListRow
                label="Notes"
                icon="document-text-outline"
                onPress={() => {
                  setMenu(false);
                  router.push({
                    pathname: '/agents/[agentId]/brief',
                    params: { agentId: agent.id, notes: '1' },
                  });
                }}
              />
            </>
          )}
          <ListRow
            label={agent.archived ? 'Restore agent' : 'Archive'}
            value={agent.archived ? '' : 'Hides it, stops reminders'}
            icon="archive-outline"
            onPress={archive}
          />
          <ListRow label="Delete agent…" icon="trash-outline" danger onPress={remove} last />
        </Group>
      </BottomSheet>
    </>
  );
}
