import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import type { Agent } from '@/domain/contracts';
import { nextFocus } from '@/domain/continuity';
import { revisitDue } from '@/domain/revisit';
import { quickGoals, suggestedDraft } from '@/fixtures/goals';
import { usePreview } from '@/preview/store';
import { Disclosure } from '@/ui/controls';
import {
  Action,
  CaptionRow,
  Icon,
  Paper,
  Pill,
  editorialStyles as layout,
  type Glyph,
} from '@/ui/editorial';
import { AppText, Screen } from '@/ui/primitives';
import { fonts, useTheme } from '@/ui/theme';

const goalIcons: Record<string, Glyph> = {
  inflation: 'trending-up',
  databases: 'database-outline',
  debate: 'account-group-outline',
};
const agentIcons: Record<string, Glyph> = {
  'agent-kubernetes': 'hub-outline',
  'agent-monetary-policy': 'bank-outline',
};

function timeSince(iso: string | null, now: number) {
  if (!iso) return 'New agent';
  const hours = Math.max(0, Math.floor((now - Date.parse(iso)) / 3_600_000));
  if (hours === 0) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

const openAgent = (agent: Agent) =>
  router.push({ pathname: '/agents/[agentId]', params: { agentId: agent.id } });
const openSetup = (agent: Agent) =>
  router.push({ pathname: '/agents/[agentId]/setup', params: { agentId: agent.id } });

export default function AgentsScreen() {
  const { agents, drafts, sessions, reminders, revisitSchedules, localStorage } = usePreview();
  const { colors } = useTheme();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(timer);
      foreground.remove();
    };
  }, []);
  const available = agents.filter((agent) => !agent.archived);
  const dueAgents = available.filter((agent) => {
    if (localStorage) {
      const due = revisitDue(agent, revisitSchedules[agent.id]);
      return due !== null && due <= now;
    }
    const reminder = reminders[agent.id];
    const last = agent.last_discussed_at;
    return reminder
      ? Date.parse(reminder) <= now
      : last &&
          now - Date.parse(last) >= 7 * 86_400_000 &&
          nextFocus(agent, sessions).source === 'recap';
  });
  const due = localStorage ? dueAgents : dueAgents.slice(0, 1);
  const active = available.filter((agent) => !due.includes(agent));
  const archived = localStorage ? agents.filter((agent) => agent.archived) : [];
  const today = new Date(now);
  const hour = today.getHours();
  const greeting = hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.';
  const date = today.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return (
    <Screen contentStyle={{ gap: 20 }}>
      <View style={layout.section}>
        <CaptionRow title="Persistent agents" detail={date} />
        <AppText kind="title" style={{ fontSize: 31, lineHeight: 39 }}>
          {greeting}
        </AppText>
        <AppText muted>
          {available.length} {available.length === 1 ? 'agent' : 'agents'} ready for your next
          practice session.
        </AppText>
        <Action
          label="Create a new agent"
          icon="plus-circle-outline"
          onPress={() => router.push('/create')}
          style={styles.create}
          trailing={
            <View style={{ marginLeft: 'auto' }}>
              <Pill label="New topic" tone="mint" center />
            </View>
          }
        />
      </View>
      {due.map((agent) => (
        <View key={agent.id} style={layout.section}>
          <CaptionRow
            title="Revisit due"
            detail={
              localStorage || reminders[agent.id]
                ? 'Revisit schedule'
                : timeSince(agent.last_discussed_at, now)
            }
            dot
          />
          <Paper style={{ gap: 16 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open ${agent.brief.name}`}
              onPress={() => openAgent(agent)}
              style={layout.section}
            >
              <View style={layout.spread}>
                <View style={[layout.micro, styles.grow]}>
                  <Pill label={agent.brief.knowledge_area} />
                  <AppText kind="heading">{agent.brief.name}</AppText>
                </View>
                <View style={[styles.agentIcon, { backgroundColor: colors.inset }]}>
                  <Icon name="cached" size={22} />
                </View>
              </View>
              <AppText kind="caption" muted>
                {agent.id === 'agent-indexes' && agent.memory_epoch === 0
                  ? 'Review how heavy secondary indexes slow down writes and impact cache performance.'
                  : nextFocus(agent, sessions).focus}
              </AppText>
            </Pressable>
            <Action
              label="Start conversation"
              icon="microphone-outline"
              small
              onPress={() => openSetup(agent)}
              style={styles.end}
            />
          </Paper>
        </View>
      ))}
      {drafts.length > 0 && (
        <View style={layout.section}>
          <CaptionRow
            title={drafts.length === 1 ? 'In flight draft' : 'In flight drafts'}
            detail={drafts.length === 1 ? timeSince(drafts[0]!.updated_at, now) : undefined}
          />
          {[...drafts].reverse().map((draft) => {
            const area = draft.details?.area || suggestedDraft(draft.opening_goal).area;
            return (
              <Paper key={draft.id} tone="inset" style={[layout.spread, styles.draft]}>
                <View style={[layout.micro, styles.grow]}>
                  <AppText kind="subheading" numberOfLines={2}>
                    {area || draft.opening_goal}
                  </AppText>
                  {Boolean(area) && (
                    <AppText muted numberOfLines={1} kind="caption">
                      {draft.id === 'draft-history'
                        ? 'Sahelian trade networks and medieval Mali'
                        : draft.opening_goal}
                    </AppText>
                  )}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Resume draft: ${draft.opening_goal}`}
                  onPress={() =>
                    router.push({ pathname: '/create', params: { draftId: draft.id } })
                  }
                  style={({ pressed }) => [
                    styles.resumeDraft,
                    { backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <AppText kind="label" style={{ fontSize: 13 }}>
                    Resume
                  </AppText>
                  <Icon name="arrow-right" color={colors.text} size={16} />
                </Pressable>
              </Paper>
            );
          })}
        </View>
      )}
      {active.length > 0 && (
        <View style={layout.section}>
          <CaptionRow title="Active agents" detail={`${active.length} active`} />
          {active.map((agent) => (
            <Paper key={agent.id}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open ${agent.brief.name}`}
                onPress={() => openAgent(agent)}
                style={layout.section}
              >
                <View style={layout.spread}>
                  <View style={[layout.micro, styles.grow]}>
                    <View style={styles.tags}>
                      <Pill
                        label={capitalize(agent.brief.default_intention)}
                        tone={agent.brief.default_intention === 'refresh' ? 'mint' : 'neutral'}
                      />
                      <AppText kind="caption" muted style={styles.area}>
                        {agent.brief.knowledge_area}
                      </AppText>
                    </View>
                    <AppText kind="heading">{agent.brief.name}</AppText>
                  </View>
                  <View style={[styles.agentIcon, { backgroundColor: colors.soft }]}>
                    <Icon name={agentIcons[agent.id] ?? 'head-lightbulb-outline'} size={22} />
                  </View>
                </View>
                <AppText kind="caption" muted numberOfLines={1}>
                  {nextFocus(agent, sessions).focus}
                </AppText>
              </Pressable>
              <View style={layout.spread}>
                <AppText kind="caption" muted>
                  {timeSince(agent.last_discussed_at, now)}
                </AppText>
                <Action
                  label={localStorage && !agent.last_discussed_at ? 'Start' : 'Resume'}
                  icon="play-outline"
                  variant="soft"
                  small
                  onPress={() => openSetup(agent)}
                />
              </View>
            </Paper>
          ))}
        </View>
      )}
      {archived.length > 0 && (
        <Paper>
          <Disclosure title={`Archived agents (${archived.length})`}>
            {archived.map((agent) => (
              <Action
                key={agent.id}
                label={agent.brief.name}
                icon="archive-outline"
                variant="soft"
                onPress={() => openAgent(agent)}
              />
            ))}
          </Disclosure>
        </Paper>
      )}
      <View style={layout.section}>
        <View style={layout.spread}>
          <AppText kind="subheading">Try a conversation goal</AppText>
          <AppText kind="caption" muted>
            Quick start
          </AppText>
        </View>
        {quickGoals.map(({ id, goal }) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityLabel={goal}
            onPress={() => router.push({ pathname: '/create', params: { example: id } })}
            style={({ pressed }) => [
              styles.quick,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Icon name={goalIcons[id] ?? 'plus'} color={colors.secondary} />
            <AppText numberOfLines={1} style={styles.grow}>
              {goal}
            </AppText>
            <Icon name="plus" color={colors.secondary} />
          </Pressable>
        ))}
      </View>
      <AppText kind="caption" muted>
        {localStorage
          ? 'Agents and drafts are saved on this device.'
          : 'Preview · Sample data and changes reset on reload.'}
      </AppText>
    </Screen>
  );
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const styles = StyleSheet.create({
  create: { justifyContent: 'flex-start', marginTop: 8, paddingHorizontal: 18 },
  grow: { flex: 1, minWidth: 0 },
  end: { alignSelf: 'flex-end' },
  area: { fontFamily: fonts.semibold, flexShrink: 1 },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  agentIcon: {
    alignSelf: 'flex-start',
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draft: { padding: 12 },
  resumeDraft: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  quick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
