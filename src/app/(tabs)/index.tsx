import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Agent } from '@/domain/contracts';
import { nextFocus } from '@/domain/continuity';
import { nextPathModule, pathProgress, type Path } from '@/domain/paths';
import { revisitDue } from '@/domain/revisit';
import { quickGoals, suggestedDraft } from '@/fixtures/goals';
import { usePreview } from '@/preview/store';
import { AppText, Button, Notice, Screen } from '@/ui/primitives';
import { NextConversation, Symbol } from '@/ui/repartee';
import { fonts, useTheme } from '@/ui/theme';
function since(iso: string | null, now: number) {
  if (!iso) return 'New';
  const hours = Math.max(0, Math.floor((now - Date.parse(iso)) / 3_600_000));
  if (hours < 1) return 'Just now';
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 7
    ? `${days}d ago`
    : new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
export default function AgentsScreen() {
  const {
    agents,
    paths,
    drafts,
    sessions,
    reminders,
    revisitSchedules,
    localStorage,
    onboardingComplete,
    completeOnboarding,
  } = usePreview();
  const [welcomeError, setWelcomeError] = useState('');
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
  const moduleIds = new Set(paths.flatMap((path) => path.modules.map(({ agentId }) => agentId)));
  const available = agents.filter((agent) => !agent.archived && !moduleIds.has(agent.id));
  const upcoming = paths.flatMap((path) => {
    const next = nextPathModule(path, agents);
    return next ? [{ ...next, path }] : [];
  });
  const due = available.filter((agent) => {
    if (localStorage) {
      const date = revisitDue(agent, revisitSchedules[agent.id]);
      return date !== null && date <= now;
    }
    return reminders[agent.id]
      ? Date.parse(reminders[agent.id]!) <= now
      : agent.last_discussed_at && now - Date.parse(agent.last_discussed_at) >= 7 * 86_400_000;
  });
  const duePath = upcoming.find(({ agent }) => {
    const date = revisitDue(agent, revisitSchedules[agent.id]);
    return date !== null && date <= now;
  });
  const continuingPath = upcoming.find(
    ({ agent, path }) =>
      agent.last_discussed_at || path.modules.some(({ status }) => status !== 'pending'),
  );
  const heroPath = due[0]
    ? undefined
    : (duePath ?? continuingPath ?? (available.length ? undefined : upcoming[0]));
  const hero = due[0] ?? heroPath?.agent ?? available[0];
  const shownPaths = paths.filter((path) => path !== heroPath?.path);
  const today = new Date(now);
  const hour = today.getHours();
  const open = (agent: Agent) =>
    router.push({ pathname: '/agents/[agentId]', params: { agentId: agent.id } });
  const openPath = (path: Path) =>
    router.push({ pathname: '/paths/[pathId]', params: { pathId: path.id } });
  const setup = (agent: Agent, direct = false) =>
    router.push({
      pathname: '/agents/[agentId]/setup',
      params: { agentId: agent.id, ...(direct ? { start: '1' } : {}) },
    });
  const create = (goal?: string) =>
    router.push(goal ? { pathname: '/create', params: { goal } } : '/create');
  if (!onboardingComplete && agents.length === 0 && drafts.length === 0 && sessions.length === 0)
    return (
      <Screen contentStyle={{ gap: 30 }}>
        <AppText kind="title" style={{ fontSize: 40, lineHeight: 45, marginTop: 20 }}>
          Talk your way into knowing it.
        </AppText>
        <AppText muted style={{ fontSize: 17, lineHeight: 26 }}>
          Create a conversation partner for anything you want to understand, keep fresh, or prepare
          to say out loud.
        </AppText>
        {[
          ['phone-portrait-outline', 'Agents, recaps and notes stay on this phone. No account.'],
          [
            'mic-outline',
            'Speech is transcribed on-device. Only text goes to the AI provider you connect.',
          ],
          ['document-lock-outline', 'Full transcripts are off unless you turn them on.'],
        ].map(([icon, text]) => (
          <View key={text} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 14 }}>
            <Symbol name={icon as 'mic-outline'} />
            <AppText style={{ flex: 1 }}>{text}</AppText>
          </View>
        ))}
        <View style={{ flexGrow: 1, minHeight: 20 }} />
        <Button
          label="Continue"
          onPress={() => {
            const result = completeOnboarding();
            setWelcomeError(result.ok ? '' : result.error.message);
          }}
        />
        {Boolean(welcomeError) && <Notice title="Could not continue">{welcomeError}</Notice>}
      </Screen>
    );
  return (
    <Screen
      contentStyle={{ gap: 28 }}
      footer={
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.canvas }}>
          <View style={{ alignItems: 'center', paddingVertical: 14 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => create()}
              style={({ pressed }) => [
                styles.newAgent,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.outline,
                  opacity: pressed ? 0.65 : 1,
                },
              ]}
            >
              <Symbol name="add" color={colors.text} size={19} />
              <AppText style={{ fontFamily: fonts.semibold }}>
                {hero || paths.length ? 'New agent' : 'Create your first agent'}
              </AppText>
            </Pressable>
          </View>
        </SafeAreaView>
      }
    >
      {hero || paths.length ? (
        <>
          <View style={{ gap: 2 }}>
            <AppText kind="caption" muted>
              {today.toLocaleDateString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}
            </AppText>
            <AppText kind="title">
              {hour < 12 ? 'Good morning.' : hour < 18 ? 'Good afternoon.' : 'Good evening.'}
            </AppText>
          </View>
          {hero && (
            <NextConversation
              strong={false}
              label={
                heroPath
                  ? `${heroPath.path.name} · module ${heroPath.index + 1} of ${heroPath.path.modules.length}`
                  : due.includes(hero)
                    ? 'Due for a revisit'
                    : 'Pick up where you left off'
              }
              name={hero.brief.name}
              focus={nextFocus(hero, sessions).focus}
              minutes={heroPath?.module.minutes ?? 10}
              intention={
                hero.brief.default_intention[0]!.toUpperCase() +
                hero.brief.default_intention.slice(1)
              }
              onStart={() => setup(hero, true)}
              onConfigure={() => setup(hero)}
              onOpen={() => open(hero)}
              {...(heroPath ? { onOpenLabel: () => openPath(heroPath.path) } : {})}
            />
          )}
        </>
      ) : (
        <View style={{ gap: 24, paddingTop: 18 }}>
          <AppText kind="title">What do you want to be able to talk about?</AppText>
          <AppText muted>Each agent is a partner for one subject. Start with a rough idea.</AppText>
          {quickGoals.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() => create(item.goal)}
              style={[styles.example, { borderColor: colors.border }]}
            >
              <AppText kind="caption" muted>
                {item.intention[0]!.toUpperCase() + item.intention.slice(1)}
              </AppText>
              <AppText kind="subheading">{item.goal}</AppText>
              <Symbol name="arrow-forward" size={18} />
            </Pressable>
          ))}
        </View>
      )}
      {(available.some((agent) => agent !== hero) ||
        shownPaths.length > 0 ||
        drafts.length > 0) && (
        <View>
          <AppText kind="caption" muted style={{ paddingBottom: 6 }}>
            Your agents
          </AppText>
          {shownPaths.map((path) => {
            const next = upcoming.find((entry) => entry.path === path);
            return (
              <Pressable
                key={path.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${path.name} path`}
                onPress={() => openPath(path)}
                style={[styles.row, { borderColor: colors.border }]}
              >
                <View style={styles.grow}>
                  <AppText kind="subheading" style={{ fontSize: 21 }}>
                    {path.name}
                  </AppText>
                  <AppText kind="caption" muted>
                    Path · {pathProgress(path)}
                    {next ? ` · next, ${next.agent.brief.name}` : ''}
                  </AppText>
                </View>
                <Symbol name="chevron-forward" size={16} color={colors.secondary} />
              </Pressable>
            );
          })}
          {available
            .filter((agent) => agent !== hero)
            .map((agent) => (
              <Pressable
                key={agent.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${agent.brief.name}`}
                onPress={() => open(agent)}
                style={[styles.row, { borderColor: colors.border }]}
              >
                <View style={styles.grow}>
                  <AppText kind="subheading" style={{ fontSize: 21 }}>
                    {agent.brief.name}
                  </AppText>
                  <AppText kind="caption" muted numberOfLines={1}>
                    {agent.brief.primary_objective}
                  </AppText>
                </View>
                <AppText kind="caption" muted>
                  {since(agent.last_discussed_at, now)}
                </AppText>
              </Pressable>
            ))}
          {[...drafts].reverse().map((draft) => (
            <Pressable
              key={draft.id}
              accessibilityRole="button"
              accessibilityLabel={`Resume draft: ${draft.opening_goal}`}
              onPress={() => router.push({ pathname: '/create', params: { draftId: draft.id } })}
              style={[styles.row, { borderColor: colors.border }]}
            >
              <View style={styles.grow}>
                <AppText kind="subheading" style={{ fontSize: 21 }}>
                  {draft.details?.area ||
                    suggestedDraft(draft.opening_goal).area ||
                    draft.opening_goal}
                </AppText>
                <AppText kind="caption" muted>
                  Unfinished draft · saved {since(draft.updated_at, now).toLowerCase()}
                </AppText>
              </View>
              <AppText kind="caption" style={{ color: colors.accent, fontFamily: fonts.semibold }}>
                Resume
              </AppText>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}
const styles = StyleSheet.create({
  row: {
    minHeight: 74,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  newAgent: {
    minHeight: 54,
    paddingHorizontal: 23,
    borderRadius: 28,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    boxShadow: '0 4px 16px rgba(31,41,51,.08)',
  },
  example: { gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 18 },
});
