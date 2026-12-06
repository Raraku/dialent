import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { memoryPreferenceTextLimit, type Session } from '@/domain/contracts';
import { canRememberPreference } from '@/domain/continuity';
import { earlierPathMemory, nextPathModule, pathForAgent } from '@/domain/paths';
import { usePreview } from '@/preview/store';
import { recapJobs } from '@/features/conversations/recap-runtime';
import { finishLocalRemoval } from '@/features/conversations/local-removal';
import { AppText, Button, Field, Notice, Screen, Stack } from '@/ui/primitives';
import {
  BottomSheet,
  CircleButton,
  Group,
  ListRow,
  MissingRecord,
  PageHeader,
  Symbol,
  TextLink,
} from '@/ui/repartee';
import { fonts, useTheme } from '@/ui/theme';
export default function RecapScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const store = usePreview();
  const session = store.sessions.find((item) => item.id === sessionId);
  const agent = store.agents.find((item) => item.id === session?.agent_id);
  if (!session || !agent)
    return (
      <>
        <PageHeader back={() => router.replace('/')} />
        <Screen>
          <MissingRecord />
        </Screen>
      </>
    );
  return <SavedRecap key={session.id} session={session} />;
}
function SavedRecap({ session }: { session: Session }) {
  const store = usePreview();
  const agent = store.agents.find((item) => item.id === session.agent_id)!;
  const { colors } = useTheme();
  const jobs = recapJobs(store);
  const status = jobs.state(session);
  const recapFailure = jobs.failureMessage(session.id);
  const recap = session.recap;
  const brief = store.briefForSession(session);
  const [tab, setTab] = useState<'recap' | 'transcript'>('recap');
  const [sourceSequences, setSourceSequences] = useState<number[]>([]);
  const [menu, setMenu] = useState(false);
  const [remember, setRemember] = useState(false);
  const [preference, setPreference] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { retainedPracticeTurns } = store;
  const turns = useMemo(
    () => (session.save_transcript ? retainedPracticeTurns(session.id) : null),
    [retainedPracticeTurns, session.save_transcript, session.id],
  );
  const back = () =>
    router.dismissTo({ pathname: '/agents/[agentId]', params: { agentId: agent.id } });
  const start = () =>
    router.push({
      pathname: '/agents/[agentId]/setup',
      params: { agentId: agent.id, recapId: session.id, start: '1' },
    });
  const date = new Date(session.started_at).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  const length =
    session.active_seconds < 60
      ? `${session.active_seconds}s`
      : `${Math.floor(session.active_seconds / 60)} min`;
  const canStart = !agent.archived && session.memory_epoch === agent.memory_epoch;
  const module = pathForAgent(store.paths, agent.id);
  const nextModule = module ? nextPathModule(module.path, store.agents, agent.id) : undefined;
  const canMoveOn =
    module && canStart && module.module.status !== 'done' && (recap || !session.connection);
  const willCarry =
    nextModule &&
    recap &&
    earlierPathMemory(store.paths, store.agents, nextModule.agent.id, store.sessions).some(
      ({ source }) => source.session_id === session.id,
    );
  const finishesPath = module?.path.modules.every(
    ({ agentId, status }) => agentId === agent.id || status !== 'pending',
  );
  function moveOn() {
    if (!module) return;
    const result = store.setPathModuleStatus(
      module.path.id,
      module.path.revision,
      agent.id,
      'done',
    );
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    if (nextModule)
      router.dismissTo({ pathname: '/agents/[agentId]', params: { agentId: nextModule.agent.id } });
    else router.dismissTo({ pathname: '/paths/[pathId]', params: { pathId: module.path.id } });
  }
  function remove(transcriptOnly: boolean) {
    Alert.alert(
      transcriptOnly ? 'Delete this transcript?' : 'Delete this conversation?',
      (transcriptOnly
        ? 'The transcript and source links will be removed. The recap stays with copied passages removed.'
        : 'The conversation, transcript, recap and saved memory from it will be removed. Future memory uses the remaining history.') +
        ' A current conversation using this agent’s history may end.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: transcriptOnly ? 'Delete transcript' : 'Delete conversation',
          style: 'destructive',
          onPress: () => {
            const result = transcriptOnly
              ? store.deleteTranscript(session.id)
              : store.deleteSession(session.id);
            if (!result.ok) {
              setError(result.error.message);
              return;
            }
            finishLocalRemoval(store, result.value);
            setMenu(false);
            setSourceSequences([]);
            setTab('recap');
            if (!transcriptOnly) back();
          },
        },
      ],
    );
  }
  function section(title: string, children: React.ReactNode) {
    return (
      <View
        style={{
          gap: 10,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
          paddingTop: 18,
        }}
      >
        <AppText kind="caption" muted>
          {title}
        </AppText>
        {children}
      </View>
    );
  }
  const tabs = session.save_transcript ? (
    <View
      style={{ flexDirection: 'row', backgroundColor: colors.soft, borderRadius: 22, padding: 3 }}
    >
      {(['recap', 'transcript'] as const).map((item) => (
        <Pressable
          key={item}
          accessibilityRole="button"
          accessibilityState={{ selected: tab === item }}
          onPress={() => {
            setTab(item);
            setSourceSequences([]);
          }}
          style={{
            paddingHorizontal: 12,
            minHeight: 34,
            borderRadius: 18,
            backgroundColor: tab === item ? colors.surface : 'transparent',
            justifyContent: 'center',
          }}
        >
          <AppText kind="caption">{item === 'recap' ? 'Recap' : 'Transcript'}</AppText>
        </Pressable>
      ))}
    </View>
  ) : (
    <AppText kind="caption" muted>
      Recap
    </AppText>
  );
  return (
    <>
      <PageHeader
        back={back}
        title={session.save_transcript ? undefined : 'Recap'}
        leading={<CircleButton icon="chevron-back" label="Back to agent" onPress={back} />}
        trailing={
          <CircleButton
            icon="ellipsis-horizontal"
            label="Conversation options"
            onPress={() => setMenu(true)}
          />
        }
      />
      {session.save_transcript && (
        <View
          style={{
            alignItems: 'center',
            marginTop: -48,
            height: 48,
            justifyContent: 'center',
            alignSelf: 'center',
          }}
        >
          {tabs}
        </View>
      )}
      <Screen>
        <View style={{ gap: 8 }}>
          <AppText kind="caption" muted>
            {date} · {length} · {session.intention[0]!.toUpperCase() + session.intention.slice(1)}
          </AppText>
          <AppText kind="title">{brief?.name ?? agent.brief.name}</AppText>
        </View>
        {session.brief_revision !== agent.revision && (
          <AppText kind="caption" muted>
            Earlier brief ·{' '}
            {brief?.primary_objective ?? 'The purpose at the time of this conversation.'}
          </AppText>
        )}
        {tab === 'transcript' ? (
          <>
            {turns?.ok && turns.value.length ? (
              turns.value.map((turn) => (
                <View
                  key={turn.sequence}
                  style={{
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.border,
                    paddingTop: 18,
                    gap: 8,
                    borderLeftWidth: sourceSequences.includes(turn.sequence) ? 3 : 0,
                    paddingLeft: sourceSequences.includes(turn.sequence) ? 12 : 0,
                  }}
                >
                  <AppText kind="caption" muted>
                    {turn.role === 'user' ? 'You' : 'Partner'} · turn {turn.sequence}
                    {turn.delivery === 'interrupted' ? ' · interrupted' : ''}
                  </AppText>
                  <AppText
                    style={{
                      fontFamily: turn.role === 'assistant' ? fonts.serifRegular : fonts.sans,
                      fontSize: turn.role === 'assistant' ? 21 : 16,
                      lineHeight: 28,
                    }}
                  >
                    {turn.text}
                  </AppText>
                  {sourceSequences.includes(turn.sequence) && (
                    <AppText kind="caption" style={{ color: colors.accent }}>
                      Source of a takeaway
                    </AppText>
                  )}
                </View>
              ))
            ) : (
              <AppText muted>
                {turns?.ok
                  ? 'No finished turns were saved.'
                  : (turns?.error.message ?? 'This transcript is unavailable.')}
              </AppText>
            )}
            <AppText kind="caption" muted>
              Saved on this phone
            </AppText>
            <TextLink label="Delete transcript" danger onPress={() => remove(true)} />
          </>
        ) : (
          <>
            {status === 'pending' && (
              <View style={{ paddingVertical: 90, gap: 16 }}>
                <AppText kind="heading">Writing your recap…</AppText>
                <AppText muted>
                  This takes a few seconds. You can go back; it will be on the agent when it’s
                  ready. Keep the app open until then.
                </AppText>
                <TextLink label="Cancel recap" onPress={() => jobs.cancel(session.id)} />
              </View>
            )}
            {status === 'unavailable_source_lost' && (
              <View style={{ paddingVertical: 60, gap: 16 }}>
                <AppText kind="heading">This recap can’t be written.</AppText>
                <AppText muted>
                  The available conversation text is no longer sufficient to make a summary. The
                  conversation still counts in your history.
                </AppText>
                <TextLink
                  label="Turn on transcript saving"
                  onPress={() => router.push('/settings')}
                />
              </View>
            )}
            {status === 'not_applicable' && !recap && (
              <View style={{ paddingVertical: 60, gap: 16 }}>
                <AppText kind="heading">No recap this time.</AppText>
                <AppText muted>
                  {session.connection
                    ? 'There was no finished user speech to summarize.'
                    : 'This was a preview. No speech or AI inference took place.'}
                </AppText>
              </View>
            )}
            {status === 'failed_retryable' && (
              <Stack>
                <AppText kind="heading">
                  {recapFailure ? 'The recap couldn’t be saved.' : 'Your recap is waiting.'}
                </AppText>
                {recapFailure && <AppText accessibilityLiveRegion="polite">{recapFailure}</AppText>}
                <AppText muted>
                  {session.save_transcript
                    ? 'Your saved transcript can be used to try again.'
                    : 'Finished turns are available briefly while the app stays open.'}{' '}
                  Generating sends the available text to this conversation’s provider.
                </AppText>
                <Button
                  label="Try writing recap"
                  onPress={async () => {
                    const result = await jobs.run(session.id);
                    setError(
                      result.ok ||
                        jobs.failureMessage(session.id) ||
                        result.error.code === 'cancelled'
                        ? ''
                        : result.error.message,
                    );
                  }}
                />
              </Stack>
            )}
            {recap && (
              <>
                {recap.coverage === 'partial' && (
                  <AppText kind="caption" muted>
                    Partial recap · covers the available part of the conversation.
                  </AppText>
                )}
                {recap.evidence_mode === 'source_deleted' && (
                  <AppText kind="caption" muted>
                    Transcript removed. Source links and copied passages have been removed.
                  </AppText>
                )}
                {recap.covered.length > 0 &&
                  section(
                    'What we covered',
                    <Stack>
                      {recap.covered.map((item, index) => (
                        <AppText key={index}>{item}</AppText>
                      ))}
                    </Stack>,
                  )}
                {recap.takeaways.length > 0 &&
                  section(
                    'Worth keeping',
                    <Stack>
                      {recap.takeaways.map((item, index) => {
                        const sources = recap.takeaway_sources?.[index];
                        return sources && session.save_transcript ? (
                          <Pressable
                            key={index}
                            accessibilityRole="button"
                            accessibilityLabel={`Show source of takeaway: ${item}`}
                            onPress={() => {
                              setSourceSequences(sources);
                              setTab('transcript');
                            }}
                            style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}
                          >
                            <AppText kind="quote" style={{ flex: 1, fontSize: 21, lineHeight: 29 }}>
                              {item}
                            </AppText>
                            <Symbol name="arrow-up-right-box" size={16} />
                          </Pressable>
                        ) : (
                          <AppText
                            key={index}
                            kind="quote"
                            style={{ fontSize: 21, lineHeight: 29 }}
                          >
                            {item}
                          </AppText>
                        );
                      })}
                    </Stack>,
                  )}
                {recap.revisit_questions.length > 0 &&
                  section(
                    'To revisit',
                    <Stack>
                      {recap.revisit_questions.map((item, index) => (
                        <AppText key={index}>{item}</AppText>
                      ))}
                    </Stack>,
                  )}
                {recap.expression_suggestion &&
                  section(
                    'A way to phrase it',
                    <AppText>{recap.expression_suggestion.text}</AppText>,
                  )}
                {!canMoveOn &&
                  section(
                    'Next time',
                    <Pressable
                      accessibilityRole="button"
                      disabled={!canStart}
                      onPress={start}
                      style={{ gap: 10 }}
                    >
                      <AppText kind="subheading">{recap.next_conversation}</AppText>
                      {canStart && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <AppText style={{ color: colors.accent }}>
                            Start next conversation
                          </AppText>
                          <Symbol name="arrow-forward" size={18} />
                        </View>
                      )}
                    </Pressable>,
                  )}
              </>
            )}
            {canMoveOn && (
              <View
                style={{
                  gap: 12,
                  borderRadius: 22,
                  padding: 18,
                  backgroundColor: colors.softAccent,
                }}
              >
                <AppText kind="caption" style={{ color: colors.accent }}>
                  {nextModule
                    ? `Module ${nextModule.index + 1} of ${module.path.modules.length}`
                    : `Module ${module.index + 1} of ${module.path.modules.length}`}
                </AppText>
                <AppText kind="heading">
                  {nextModule
                    ? `Ready for ${nextModule.agent.brief.name}?`
                    : finishesPath
                      ? 'Ready to finish this path?'
                      : 'Ready to mark this module done?'}
                </AppText>
                {willCarry && <AppText muted>It can pick up from points in this recap.</AppText>}
                <Button
                  label={nextModule ? 'Move on' : finishesPath ? 'Finish path' : 'Mark module done'}
                  onPress={moveOn}
                />
                <TextLink label="One more talk on this first" onPress={start} />
              </View>
            )}
            <View style={{ flexGrow: 1, minHeight: 16 }} />
            <Button label="Back to agent" onPress={back} />
          </>
        )}
        {Boolean(error) && <Notice title="Conversation update">{error}</Notice>}
        {Boolean(notice) && <AppText accessibilityLiveRegion="polite">{notice}</AppText>}
      </Screen>
      <BottomSheet label="conversation options" visible={menu} onClose={() => setMenu(false)}>
        <AppText kind="heading">Conversation options</AppText>
        <Group>
          {canRememberPreference(agent, session) && (
            <ListRow
              label="Remember a preference"
              icon="bookmark-outline"
              onPress={() => {
                setMenu(false);
                setRemember(true);
              }}
            />
          )}
          {session.save_transcript && (
            <ListRow
              label="Delete transcript"
              danger
              icon="reader-outline"
              onPress={() => remove(true)}
            />
          )}
          <ListRow
            label="Delete conversation"
            danger
            icon="trash-outline"
            onPress={() => remove(false)}
            last
          />
        </Group>
      </BottomSheet>
      <BottomSheet
        label="remember a preference"
        visible={remember}
        onClose={() => setRemember(false)}
      >
        <AppText kind="heading">Remember a preference</AppText>
        <AppText muted>Only this agent uses it in future conversations.</AppText>
        <Field
          label="Preference"
          value={preference}
          onChangeText={setPreference}
          multiline
          maxLength={memoryPreferenceTextLimit}
          placeholder="Use one concrete example at a time."
        />
        <Button
          label="Save preference"
          disabled={!preference.trim()}
          onPress={() => {
            const result = store.rememberPreference(session.id, preference);
            if (!result.ok) {
              setError(result.error.message);
              return;
            }
            setRemember(false);
            setPreference('');
            setNotice('Saved in What it remembers.');
          }}
        />
      </BottomSheet>
    </>
  );
}
