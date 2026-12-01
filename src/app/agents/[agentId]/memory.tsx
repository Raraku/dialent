import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { agentContextNotes, agentMemory, agentPreferences } from '@/domain/continuity';
import { earlierPathMemory, pathForAgent } from '@/domain/paths';
import { releasePracticeRuntime } from '@/features/conversations/practice-runtime';
import { CarriedMemory } from '@/features/paths/path-components';
import { usePreview } from '@/preview/store';
import { AppText, Notice, Screen } from '@/ui/primitives';
import { CircleButton, MissingRecord, TextLink } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';
export default function AgentMemoryScreen() {
  const { agentId } = useLocalSearchParams<{ agentId: string }>();
  const store = usePreview();
  const agent = store.agents.find((item) => item.id === agentId);
  const { colors } = useTheme();
  const [error, setError] = useState('');
  if (!agent)
    return (
      <Screen>
        <MissingRecord />
      </Screen>
    );
  const recaps = agentMemory(agent, store.sessions);
  const module = pathForAgent(store.paths, agent.id);
  const carried = earlierPathMemory(store.paths, store.agents, agent.id, store.sessions);
  const preferences = agentPreferences(agent, store.sessions);
  const items = [
    ...agentContextNotes(agent, store.sessions).map((item) => ({
      key: item.id,
      text: item.text,
      source: item.source,
      savedContext: true,
      webSource: item.web_source,
      remove: () => store.removeContextNote(agent.id, item.id),
    })),
    ...preferences.map((item) => ({
      key: item.id,
      text: item.text,
      source: item.source,
      savedContext: false,
      webSource: undefined,
      remove: () => store.removePreference(agent.id, item.id),
    })),
    ...recaps.flatMap((item) => {
      const session = store.sessions.find((session) => session.id === item.source.session_id)!;
      const visible = [
        ...session
          .recap!.covered.filter((value) => !session.forgotten_memory?.includes(value))
          .slice(0, 2),
        ...session
          .recap!.revisit_questions.filter((value) => !session.forgotten_memory?.includes(value))
          .slice(0, 2),
      ];
      return visible.map((text, index) => ({
        key: `${session.id}-${index}`,
        text,
        source: session.id,
        savedContext: false,
        webSource: undefined,
        remove: () => store.forgetRecapItem(agent.id, session.id, text),
      }));
    }),
  ];
  function remove(item: (typeof items)[number]) {
    const active = store.getSnapshot().activeSession;
    Alert.alert(
      'Remove this memory?',
      'Future conversations will stop using it. The conversation stays in history.' +
        (active?.agent_id === agent?.id ||
        active?.path_memory_sources?.some(({ session_id }) => session_id === item.source)
          ? ' The current conversation will end if it uses this memory.'
          : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            const result = item.remove();
            setError(result.ok ? '' : result.error.message);
            if (result.ok && result.value) void releasePracticeRuntime(result.value);
          },
        },
      ],
    );
  }
  function reset() {
    if (!agent) return;
    const count = store.sessions.filter((item) => item.agent_id === agent.id).length;
    Alert.alert(
      'Reset memory?',
      module
        ? `This module’s own memory will be reset. Your ${count} past conversations stay visible in history. Earlier modules can still contribute their recaps. An active conversation using the reset memory will end.`
        : `Future conversations start fresh. Your ${count} past conversations and their recaps stay visible in history. An active conversation with this agent will end.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset memory',
          style: 'destructive',
          onPress: () => {
            const result = store.resetMemory(agent.id, agent.memory_epoch);
            setError(result.ok ? '' : result.error.message);
            if (result.ok && result.value) void releasePracticeRuntime(result.value);
          },
        },
      ],
    );
  }
  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <AppText kind="caption" muted>
          {agent.brief.name}
        </AppText>
        <AppText kind="title">What it remembers</AppText>
      </View>
      <AppText muted>
        {module
          ? 'Saved notes and preferences belong to this module. Later modules can use points from its recaps.'
          : 'Used to pick up where you left off. Only this agent sees it.'}
      </AppText>
      {carried.map((item) => (
        <CarriedMemory key={item.source.session_id} item={item} expanded />
      ))}
      {!agent.archived && (
        <AppText kind="caption" muted>
          Say “Remember that…” to save a note, or “Save those search results” to keep source
          excerpts.
        </AppText>
      )}
      {items.length ? (
        <View>
          {items.map((item) => {
            const source = store.sessions.find((session) => session.id === item.source);
            return (
              <View
                key={item.key}
                style={{
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.border,
                  paddingVertical: 16,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <View style={{ flex: 1, gap: 8 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Open source of ${item.text}`}
                    onPress={() =>
                      router.push({
                        pathname: '/sessions/[sessionId]/recap',
                        params: { sessionId: item.source },
                      })
                    }
                    style={{ gap: 8 }}
                  >
                    {item.webSource && (
                      <AppText kind="caption" muted>
                        {item.webSource.title}
                        {item.webSource.heading ? ` · ${item.webSource.heading}` : ''}
                      </AppText>
                    )}
                    <AppText>{item.text}</AppText>
                    <AppText kind="caption" muted>
                      {item.savedContext ? 'Saved context · ' : 'From '}
                      {source
                        ? new Date(source.started_at).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })
                        : 'conversation'}
                    </AppText>
                  </Pressable>
                  {item.webSource && (
                    <TextLink
                      label="Open web source"
                      onPress={() => {
                        const url = item.webSource?.url;
                        if (url)
                          void Linking.openURL(url).catch(() =>
                            setError('Could not open the web source.'),
                          );
                      }}
                    />
                  )}
                </View>
                <CircleButton
                  icon="close"
                  label={`Remove memory: ${item.text}`}
                  onPress={() => remove(item)}
                />
              </View>
            );
          })}
        </View>
      ) : (
        <AppText muted>
          Nothing yet. Useful ideas from your conversations will collect here.
        </AppText>
      )}
      {items.length > 0 && <TextLink label="Reset memory" danger onPress={reset} />}
      {Boolean(error) && <Notice title="Could not update memory">{error}</Notice>}
    </Screen>
  );
}
