import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, ImageBackground, StyleSheet, View } from 'react-native';
import { memoryPreferenceTextLimit, type Session } from '@/domain/contracts';
import { canRememberPreference } from '@/domain/continuity';
import { usePreview } from '@/preview/store';
import { recapJobs } from '@/features/conversations/recap-runtime';
import { finishLocalRemoval } from '@/features/conversations/local-removal';
import {
  Action,
  Dot,
  Icon,
  Paper,
  Pill,
  TextAction,
  editorialStyles as layout,
  type Glyph,
} from '@/ui/editorial';
import { AppText, EmptyState, ErrorState, Field, Notice, Screen, Stack } from '@/ui/primitives';
import { Disclosure } from '@/ui/controls';
import { fonts, useTheme } from '@/ui/theme';

const timelineBars = [5, 10, 14, 7, 17, 12, 10, 15, 7, 17, 20, 12, 10, 15, 7, 5];

export default function RecapScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const { sessions, agents, briefForSession, reminders, setReminder } = usePreview();
  const { colors } = useTheme();
  const session = sessions.find((item) => item.id === sessionId);
  const agent = agents.find((item) => item.id === session?.agent_id);
  if (!session || !agent)
    return (
      <Screen>
        <ErrorState
          title="Conversation not found"
          detail="This conversation isn’t available."
          onRetry={() => router.replace('/history')}
        />
      </Screen>
    );

  const recap = session.recap;
  const currentRecap = recap && session.memory_epoch === agent.memory_epoch && !agent.archived;
  const historicalBrief = briefForSession(session);
  const agentName = historicalBrief?.name ?? agent.brief.name;
  const returnToAgent = () =>
    router.dismissTo({ pathname: '/agents/[agentId]', params: { agentId: agent.id } });
  const date = new Date(session.started_at).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  const runtime = `${Math.floor(session.active_seconds / 60)}m ${session.active_seconds % 60}s`;
  const reminder = reminders[agent.id];
  return (
    <Screen contentStyle={{ gap: 16 }}>
      <View style={layout.spread}>
        <TextAction label="Back to agent" icon="chevron-left" onPress={returnToAgent} muted />
        <AppText kind="eyebrow" muted>
          Archival entry
        </AppText>
      </View>
      <Stack style={{ gap: 5 }}>
        <AppText kind="caption" muted>
          {date} · {runtime} runtime
        </AppText>
        <AppText kind="title">Session recap</AppText>
        <View style={layout.inline}>
          <Dot />
          <AppText kind="quote" style={{ color: colors.accent }}>
            {agentName}
          </AppText>
          <AppText kind="caption" muted style={{ textTransform: 'capitalize' }}>
            · {session.intention} mode
          </AppText>
        </View>
      </Stack>
      {session.connection && historicalBrief && session.brief_revision !== agent.revision && (
        <Notice title="Purpose at the time">{historicalBrief.primary_objective}</Notice>
      )}
      {session.connection ? (
        <PracticeRecap key={session.id} session={session} />
      ) : !recap ? (
        <EmptyState
          title="No recap in this preview"
          detail="No speech or AI inference took place. You can explore an authored sample recap instead."
          action={{
            label: 'View sample recap',
            onPress: () =>
              router.replace({
                pathname: '/sessions/[sessionId]/recap',
                params: { sessionId: 'session-indexes' },
              }),
          }}
        />
      ) : (
        <>
          <ImageBackground
            source={require('../../../../assets/editorial/reading-room.jpg')}
            resizeMode="cover"
            style={styles.hero}
            imageStyle={{ borderRadius: 12 }}
          >
            <View style={[layout.spread, styles.imageCaption, { backgroundColor: colors.inset }]}>
              <AppText kind="eyebrow">Sample session recap</AppText>
              <Icon name="check-decagram-outline" />
            </View>
          </ImageBackground>
          <Paper tone="soft" style={[layout.inline, { alignItems: 'flex-start', padding: 14 }]}>
            <View style={[styles.noticeIcon, { backgroundColor: colors.inset }]}>
              <Icon name="lock-outline" size={17} />
            </View>
            <Stack style={[styles.grow, { gap: 3 }]}>
              <AppText kind="label" style={{ fontSize: 13 }}>
                Transcript off
              </AppText>
              <AppText kind="caption" muted>
                This authored recap has no saved transcript or recording.
              </AppText>
            </Stack>
          </Paper>
          <Paper style={{ padding: 14, gap: 8 }}>
            <View style={layout.spread}>
              <View style={layout.inline}>
                <Icon name="waveform" />
                <AppText kind="caption" style={{ fontFamily: fonts.semibold }}>
                  Session audio timeline
                </AppText>
              </View>
              <AppText kind="caption" muted>
                No playback
              </AppText>
            </View>
            <View
              style={styles.timeline}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              aria-hidden
            >
              {timelineBars.map((height, index) => (
                <View
                  key={index}
                  style={{
                    flex: 1,
                    height,
                    borderRadius: 10,
                    backgroundColor: colors.accent,
                    opacity: 0.2 + (height - 5) / 20,
                  }}
                />
              ))}
            </View>
          </Paper>
          <RecapCard title="What we covered" icon="book-open-page-variant-outline">
            <AppText kind="caption" muted>
              Key threads from the example conversation:
            </AppText>
            {recap.covered.map((item) => (
              <View key={item} style={styles.bullet}>
                <View style={{ paddingTop: 8 }}>
                  <Dot size={6} />
                </View>
                <AppText style={styles.grow}>{item}</AppText>
              </View>
            ))}
          </RecapCard>
          <RecapCard title="Useful takeaways & distinctions" icon="lightbulb-outline">
            <View
              style={[
                styles.takeaways,
                { backgroundColor: colors.soft, borderLeftColor: colors.accent },
              ]}
            >
              {recap.takeaways.map((item) => (
                <AppText key={item} kind="quote" style={{ fontSize: 18, lineHeight: 26 }}>
                  {item}
                </AppText>
              ))}
            </View>
          </RecapCard>
          <RecapCard title="Questions to revisit" icon="help-circle-outline">
            <AppText kind="caption" muted>
              A question to carry into your next conversation:
            </AppText>
            {recap.revisit_questions.map((item) => (
              <View key={item} style={[styles.question, { backgroundColor: colors.soft }]}>
                <Icon name="compass-outline" />
                <AppText style={styles.grow}>{item}</AppText>
              </View>
            ))}
          </RecapCard>
          <Paper tone="inset">
            <View style={layout.spread}>
              <Pill
                label={currentRecap ? 'Suggested next conversation' : 'Suggested at the time'}
                tone="mint"
                center
              />
              <Icon name="arrow-right-top" />
            </View>
            <AppText kind="heading">{recap.next_conversation}</AppText>
            <AppText muted>Use this as a quick refresher before your next discussion.</AppText>
            <View style={layout.inline}>
              <Icon name="clock-outline" />
              <AppText kind="caption" style={{ color: colors.accent }}>
                Estimated duration: ~5 minutes
              </AppText>
            </View>
          </Paper>
        </>
      )}
      <Stack style={{ gap: 8, marginTop: 8 }}>
        <Action label="Return to agent" icon="forum-outline" onPress={returnToAgent} />
        {session.connection && !agent.archived && (
          <Action
            label="Revisit schedule"
            icon="calendar-blank-outline"
            variant="soft"
            onPress={() =>
              router.push({ pathname: '/agents/[agentId]/reminder', params: { agentId: agent.id } })
            }
          />
        )}
        {currentRecap && (
          <>
            <Action
              label="Practice next conversation"
              icon="play-outline"
              variant="soft"
              onPress={() =>
                router.push({
                  pathname: '/agents/[agentId]/setup',
                  params: {
                    agentId: agent.id,
                    mode: 'refresh',
                    duration: '5',
                    recapId: session.id,
                  },
                })
              }
            />
            {!session.connection && (
              <View style={{ alignItems: 'center' }}>
                <TextAction
                  label={reminder ? 'Remove preview reminder' : 'Remind me in 7 days'}
                  icon="calendar-blank-outline"
                  muted
                  onPress={() =>
                    setReminder(
                      agent.id,
                      reminder ? null : new Date(Date.now() + 7 * 86_400_000).toISOString(),
                    )
                  }
                />
                {reminder && (
                  <AppText
                    kind="caption"
                    muted
                    accessibilityLiveRegion="polite"
                    style={{ textAlign: 'center' }}
                  >
                    Revisit marked for{' '}
                    {new Date(reminder).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })}{' '}
                    in this preview. No notification is scheduled.
                  </AppText>
                )}
              </View>
            )}
          </>
        )}
      </Stack>
    </Screen>
  );
}

function PracticeRecap({ session }: { session: Session }) {
  const store = usePreview();
  const { retainedPracticeTurns } = store;
  const jobs = recapJobs(store);
  const status = jobs.state(session);
  const [error, setError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [showSources, setShowSources] = useState(false);
  const [preference, setPreference] = useState('');
  const [preferenceError, setPreferenceError] = useState('');
  const [preferenceNotice, setPreferenceNotice] = useState('');
  const agent = store.agents.find((item) => item.id === session.agent_id);
  const turns = useMemo(
    () => (session.save_transcript ? retainedPracticeTurns(session.id) : null),
    [retainedPracticeTurns, session.id, session.save_transcript],
  );
  const recap = session.recap;
  const citations =
    turns?.ok && recap?.source_turn_sequences
      ? turns.value.filter(({ sequence }) => recap.source_turn_sequences?.includes(sequence))
      : [];
  const phaseText = {
    pending: ['Preparing your recap', 'You can leave this screen while Repartee stays open.'],
    ready: [
      'Recap saved',
      recap?.evidence_mode === 'source_deleted'
        ? 'Its source transcript was deleted. This summary keeps only the remaining recap content.'
        : 'This recap is available on this device.',
    ],
    failed_retryable: [
      'Recap can be generated',
      session.save_transcript
        ? 'The saved transcript can be used to try again.'
        : 'Unsaved turns are available for up to five minutes after the session ended.',
    ],
    unavailable_source_lost: [
      'Recap source unavailable',
      'The available conversation text is insufficient to generate a recap.',
    ],
    not_applicable: ['No recap for this session', 'There was no finalized user speech.'],
  };
  const [title, detail] = phaseText[status] as [string, string];
  function confirmDelete(transcriptOnly: boolean) {
    const active = store.getSnapshot().activeSession;
    const endsPractice =
      active?.agent_id === session.agent_id &&
      (active.status === 'active' || active.status === 'paused');
    const label = transcriptOnly ? 'Delete transcript' : 'Delete session';
    Alert.alert(
      transcriptOnly ? 'Delete this transcript?' : 'Delete this conversation?',
      (transcriptOnly
        ? 'The transcript and links to it will be removed. Any saved recap will remain with copied passages removed.'
        : 'This removes the session, its transcript, its recap, and preferences saved from it. Future memory and revisits will use the remaining history.') +
        (endsPractice ? ' The current conversation with this agent will end.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: label,
          style: 'destructive',
          onPress: () => {
            const result = transcriptOnly
              ? store.deleteTranscript(session.id)
              : store.deleteSession(session.id);
            setDeleteError(result.ok ? '' : result.error.message);
            if (!result.ok) return;
            setShowSources(false);
            finishLocalRemoval(store, result.value);
            if (!transcriptOnly) router.dismissTo('/history');
          },
        },
      ],
    );
  }
  return (
    <>
      <AppText kind="caption" muted>
        {session.status === 'interrupted' ? 'Session interrupted' : 'Session completed'}
      </AppText>
      <Notice title={title}>{detail}</Notice>
      {status === 'pending' && (
        <Action label="Cancel recap" variant="soft" onPress={() => jobs.cancel(session.id)} />
      )}
      {status === 'failed_retryable' && (
        <>
          <AppText kind="caption" muted>
            Generating sends available turns to the session’s endpoint. Your provider may charge for
            it.
          </AppText>
          <Action
            label="Generate recap"
            onPress={async () => {
              setError('');
              const result = await jobs.run(session.id);
              if (!result.ok && result.error.code !== 'cancelled') setError(result.error.message);
            }}
          />
          {!session.save_transcript && (
            <TextAction
              label="Discard unsaved recap source"
              muted
              onPress={() => jobs.discardSource(session.id)}
            />
          )}
        </>
      )}
      {error && status === 'failed_retryable' ? (
        <Notice title="Recap update">{error}</Notice>
      ) : null}
      {recap && (
        <>
          {recap.coverage === 'partial' && (
            <Notice title="Partial recap">
              This summary covers the available portion of your conversation.
            </Notice>
          )}
          {recap.covered.length > 0 && (
            <RecapCard title="What we covered" icon="book-open-page-variant-outline">
              {recap.covered.map((item, index) => (
                <AppText key={index}>{item}</AppText>
              ))}
            </RecapCard>
          )}
          {Boolean(recap.takeaways.length) && (
            <RecapCard title="Useful takeaways" icon="lightbulb-outline">
              {recap.takeaways.map((item, index) => (
                <Stack key={index} style={{ gap: 4 }}>
                  {recap.takeaway_roles?.[index] && (
                    <AppText kind="eyebrow" muted>
                      {recap.takeaway_roles[index] === 'user'
                        ? 'Your contribution'
                        : 'Partner explanation'}
                    </AppText>
                  )}
                  <AppText>{item}</AppText>
                </Stack>
              ))}
            </RecapCard>
          )}
          {Boolean(recap.revisit_questions.length) && (
            <RecapCard title="Questions to revisit" icon="help-circle-outline">
              {recap.revisit_questions.map((item, index) => (
                <AppText key={index}>{item}</AppText>
              ))}
            </RecapCard>
          )}
          {recap.expression_suggestion && (
            <RecapCard title="A way to phrase it" icon="message-text-outline">
              <AppText>{recap.expression_suggestion.text}</AppText>
            </RecapCard>
          )}
          <RecapCard title="Suggested next conversation" icon="arrow-right-top">
            <AppText>{recap.next_conversation}</AppText>
          </RecapCard>
          {Boolean(citations.length) && (
            <>
              <TextAction
                label={showSources ? 'Hide source turns' : 'Show source turns'}
                onPress={() => setShowSources((value) => !value)}
              />
              {showSources && (
                <Paper>
                  {citations.map((item) => (
                    <AppText key={item.sequence}>
                      Turn {item.sequence} · {item.text}
                    </AppText>
                  ))}
                </Paper>
              )}
            </>
          )}
        </>
      )}
      {canRememberPreference(agent, session) && (
        <Paper>
          <Disclosure title="Remember a preference">
            <AppText muted>
              Save a preference you want this agent to use in future conversations.
            </AppText>
            <Field
              label="Preference for future conversations"
              value={preference}
              onChangeText={(value) => {
                setPreference(value);
                setPreferenceError('');
                setPreferenceNotice('');
              }}
              placeholder="Use simpler examples."
              multiline
              maxLength={memoryPreferenceTextLimit}
            />
            <Action
              label="Save preference"
              variant="soft"
              disabled={!preference.trim()}
              onPress={() => {
                const result = store.rememberPreference(session.id, preference);
                if (!result.ok) {
                  setPreferenceError(result.error.message);
                  return;
                }
                setPreference('');
                setPreferenceError('');
                setPreferenceNotice('Saved in this agent’s Conversation memory.');
              }}
            />
            {Boolean(preferenceError) && (
              <AppText accessibilityRole="alert">{preferenceError}</AppText>
            )}
            {Boolean(preferenceNotice) && (
              <AppText accessibilityLiveRegion="polite">{preferenceNotice}</AppText>
            )}
          </Disclosure>
        </Paper>
      )}
      <Paper>
        <AppText kind="heading">
          {session.save_transcript
            ? 'Saved transcript'
            : session.transcript_deleted
              ? 'Transcript deleted'
              : 'Transcript off'}
        </AppText>
        {turns?.ok ? (
          turns.value.length ? (
            turns.value.map((turn) => (
              <Stack key={turn.sequence}>
                <AppText kind="eyebrow" muted>
                  {turn.role === 'user' ? 'You' : 'Partner'}
                  {turn.delivery === 'interrupted' ? ' · Interrupted' : ''}
                </AppText>
                <AppText>{turn.text}</AppText>
              </Stack>
            ))
          ) : (
            <AppText muted>No finalized text was saved for this session.</AppText>
          )
        ) : (
          <AppText muted>
            {turns?.error.message ??
              (session.transcript_deleted
                ? 'This session no longer has saved turns.'
                : 'This session has no saved transcript.')}
          </AppText>
        )}
      </Paper>
      {session.save_transcript && (
        <Action label="Delete transcript" variant="danger" onPress={() => confirmDelete(true)} />
      )}
      <Action label="Delete session" variant="danger" onPress={() => confirmDelete(false)} />
      {Boolean(deleteError) && <Notice title="Could not delete data">{deleteError}</Notice>}
    </>
  );
}

function RecapCard({
  title,
  icon,
  children,
}: React.PropsWithChildren<{ title: string; icon: Glyph }>) {
  return (
    <Paper>
      <View style={layout.inline}>
        <Icon name={icon} size={21} />
        <AppText kind="subheading" style={styles.grow}>
          {title}
        </AppText>
      </View>
      {children}
    </Paper>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  hero: { height: 130, borderRadius: 12, overflow: 'hidden', justifyContent: 'flex-end' },
  imageCaption: { paddingVertical: 10, paddingHorizontal: 14, opacity: 0.94 },
  noticeIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeline: { height: 24, flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  bullet: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  takeaways: { borderRadius: 9, borderLeftWidth: 4, padding: 12, gap: 10 },
  question: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 9,
  },
});
