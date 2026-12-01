import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { nextPathModule, pathProgress } from '@/domain/paths';
import { ModuleConversation } from '@/features/paths/path-components';
import { usePreview } from '@/preview/store';
import { AppText, Screen } from '@/ui/primitives';
import { CircleButton, MissingRecord, PageHeader, Symbol } from '@/ui/repartee';
import { fonts, useTheme } from '@/ui/theme';

export default function PathScreen() {
  const { pathId } = useLocalSearchParams<{ pathId: string }>();
  const { agents, paths, sessions } = usePreview();
  const { colors } = useTheme();
  const path = paths.find((item) => item.id === pathId);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!path)
    return (
      <>
        <PageHeader back={back} />
        <Screen>
          <MissingRecord />
        </Screen>
      </>
    );
  const next = nextPathModule(path, agents);
  const change = () =>
    router.push({ pathname: '/paths/[pathId]/change', params: { pathId: path.id } });
  return (
    <>
      <PageHeader
        back={back}
        trailing={<CircleButton icon="ellipsis-horizontal" label="Path options" onPress={change} />}
      />
      <Screen contentStyle={{ gap: 16 }}>
        <View style={{ gap: 8 }}>
          <AppText kind="caption" style={{ color: colors.accent }}>
            {path.area} · Path · {pathProgress(path)}
          </AppText>
          <AppText kind="title">{path.name}</AppText>
          <AppText muted>{path.objective}</AppText>
        </View>
        {next ? (
          <ModuleConversation
            agent={next.agent}
            module={next.module}
            label={`Up next · module ${next.index + 1}`}
            sessions={sessions}
          />
        ) : (
          <AppText muted>
            {path.modules.every(({ status }) => status !== 'pending')
              ? 'Path complete'
              : 'No module up next'}
          </AppText>
        )}
        <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border }}>
          {path.modules.map((module) => {
            const agent = agents.find((item) => item.id === module.agentId);
            if (!agent) return null;
            const count = sessions.filter(
              (session) =>
                session.agent_id === agent.id &&
                (session.status === 'completed' || session.status === 'interrupted'),
            ).length;
            const status = [
              agent.archived ? 'Archived' : undefined,
              module.status === 'done'
                ? count
                  ? `Done · ${count} ${count === 1 ? 'talk' : 'talks'}`
                  : 'Done'
                : module.status === 'skipped'
                  ? 'Skipped'
                  : next?.module === module
                    ? 'Up next'
                    : undefined,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <Pressable
                key={agent.id}
                accessibilityRole="button"
                accessibilityLabel={`Open ${agent.brief.name}${status ? `, ${status}` : ''}`}
                onPress={() =>
                  router.push({ pathname: '/agents/[agentId]', params: { agentId: agent.id } })
                }
                style={({ pressed }) => [
                  styles.row,
                  { borderColor: colors.border, opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <View
                  style={[
                    styles.status,
                    {
                      borderColor:
                        module.status !== 'pending' || next?.module === module
                          ? colors.accent
                          : colors.outline,
                      backgroundColor: module.status !== 'pending' ? colors.accent : 'transparent',
                    },
                  ]}
                >
                  {module.status !== 'pending' && (
                    <Symbol name="checkmark" color={colors.onAccent} size={13} />
                  )}
                </View>
                <AppText
                  style={{ flex: 1, fontFamily: fonts.serifRegular, fontSize: 18, lineHeight: 23 }}
                >
                  {agent.brief.name}
                </AppText>
                {Boolean(status) && (
                  <AppText
                    kind="caption"
                    style={{
                      color: next?.module === module ? colors.accent : colors.secondary,
                      maxWidth: '42%',
                      textAlign: 'right',
                    }}
                  >
                    {status}
                  </AppText>
                )}
              </Pressable>
            );
          })}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={change}
          style={({ pressed }) => [styles.change, { opacity: pressed ? 0.65 : 1 }]}
        >
          <Symbol name="create-outline" size={18} />
          <AppText style={{ color: colors.accent, fontFamily: fonts.semibold }}>
            Change the path
          </AppText>
        </Pressable>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingVertical: 10,
    minHeight: 51,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  status: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  change: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 10,
    gap: 6,
  },
});
