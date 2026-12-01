import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import type { Agent, Session } from '@/domain/contracts';
import { nextFocus } from '@/domain/continuity';
import type { Path, PathMemory, PathModule } from '@/domain/paths';
import { AppText } from '@/ui/primitives';
import { NextConversation, Symbol } from '@/ui/repartee';
import { fonts, useTheme } from '@/ui/theme';

export function PathBack({ path }: { path: Path }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Back to ${path.name} path`}
      onPress={() => router.dismissTo({ pathname: '/paths/[pathId]', params: { pathId: path.id } })}
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: colors.surface,
          borderColor: colors.outline,
          opacity: pressed ? 0.65 : 1,
        },
      ]}
    >
      <Symbol name="chevron-back" size={18} color={colors.text} />
      <AppText style={{ flexShrink: 1, fontFamily: fonts.medium }} numberOfLines={1}>
        {path.name}
      </AppText>
    </Pressable>
  );
}

export function ModuleConversation({
  agent,
  module,
  label,
  sessions,
}: {
  agent: Agent;
  module: PathModule;
  label: string;
  sessions: Session[];
}) {
  const intention = agent.brief.default_intention;
  const setup = (direct = false) =>
    router.push({
      pathname: '/agents/[agentId]/setup',
      params: { agentId: agent.id, ...(direct ? { start: '1' } : {}) },
    });
  return (
    <NextConversation
      label={label}
      name={agent.brief.name}
      focus={nextFocus(agent, sessions).focus}
      intention={intention[0]!.toUpperCase() + intention.slice(1)}
      minutes={module.minutes}
      onOpen={() => router.push({ pathname: '/agents/[agentId]', params: { agentId: agent.id } })}
      onStart={() => setup(true)}
      onConfigure={() => setup()}
    />
  );
}

export function CarriedMemory({
  item,
  expanded = false,
}: {
  item: PathMemory;
  expanded?: boolean;
}) {
  const { colors } = useTheme();
  const points = [...item.concepts, ...item.questions];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open recap from module ${item.moduleNumber}, ${item.name}`}
      onPress={() =>
        router.push({
          pathname: '/sessions/[sessionId]/recap',
          params: { sessionId: item.source.session_id },
        })
      }
      style={({ pressed }) => [
        styles.memory,
        {
          borderColor: colors.border,
          backgroundColor: colors.surface,
          opacity: pressed ? 0.65 : 1,
        },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <AppText kind="caption" muted style={{ flex: 1 }}>
          Carried over from module {item.moduleNumber}
          {expanded ? ` · ${item.name}` : ''}
        </AppText>
        <Symbol name="arrow-up-right-box" size={16} />
      </View>
      {(expanded ? points : points.slice(0, 1)).map((point, index) => (
        <AppText key={index} kind="quote" style={{ fontSize: 19, lineHeight: 25 }}>
          {point}
        </AppText>
      ))}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingLeft: 10,
    paddingRight: 14,
    minHeight: 42,
    maxWidth: 250,
  },
  memory: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 7 },
});
