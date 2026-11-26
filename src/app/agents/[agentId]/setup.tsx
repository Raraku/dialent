import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Linking, StyleSheet, Switch, View } from 'react-native';
import { IntentionSelector, SessionLengthPicker } from '@/features/agents/components';
import {
  intentionSchema,
  scenarioSchema,
  type Intention,
  type PracticeConnection,
} from '@/domain/contracts';
import { nextFocus } from '@/domain/continuity';
import { fixtureSessions } from '@/fixtures/data';
import { usePreview } from '@/preview/store';
import { usePracticeSetup } from '@/features/conversations/use-practice-setup';
import {
  ConversationAttachments,
  type AttachmentDraft,
} from '@/features/conversations/conversation-attachments';

import { closePracticeWithRecap, sessionSeconds } from '@/features/conversations/practice-runtime';
import { practiceLimitReached } from '@/services/practice/limits';
import { voiceReadiness } from '@/services/voice/readiness';
import { practiceNotesLimit } from '@/services/practice/context';
import { attachmentProblem } from '@/services/practice/attachments';
import { Disclosure, ToggleRow } from '@/ui/controls';
import {
  Action,
  Icon,
  Paper,
  Pill,
  Rule,
  TextAction,
  editorialStyles as layout,
} from '@/ui/editorial';
import { AppText, ErrorState, Field, Notice, Screen, Stack } from '@/ui/primitives';
import { fonts, useTheme } from '@/ui/theme';

const rehearsalFields = [
  ['audience', 'Audience', 500],
  ['ai_role', 'Partner role', 500],
  ['position', 'Position', 500],
  ['event_date', 'Event date (YYYY-MM-DD)', 10],
] as const;

export default function SetupScreen() {
  const { agentId, mode, duration, recapId } = useLocalSearchParams<{
    agentId: string;
    mode?: string;
    duration?: string;
    recapId?: string;
  }>();
  const store = usePreview();
  const {
    agents,
    sessions,
    activeSession,
    beginSession,
    expirePracticeSession,
    transcriptDefault,
    localStorage,
    activeSince,
  } = store;
  const readiness = usePracticeSetup(localStorage);
  const { colors } = useTheme();
  const agent = agents.find((item) => item.id === agentId);
  const requestedMode = intentionSchema.safeParse(mode);
  const selectedRecap = sessions.find(
    (item) =>
      item.id === recapId &&
      item.agent_id === agent?.id &&
      item.memory_epoch === agent.memory_epoch &&
      item.recap,
  );
  const [saveTranscript, setSaveTranscript] = useState(transcriptDefault);
  const [error, setError] = useState('');
  const [intention, setIntention] = useState<Intention>(
    requestedMode.success ? requestedMode.data : (agent?.brief.default_intention ?? 'build'),
  );
  const [minutes, setMinutes] = useState<5 | 10 | 15>(
    duration === '5' ? 5 : duration === '15' ? 15 : 10,
  );
  const suggestedFocus = agent
    ? !requestedMode.success &&
      agent.id === 'agent-indexes' &&
      agent.memory_epoch === 0 &&
      agent.brief.default_intention === 'prepare'
      ? fixtureSessions[0]!.focus
      : (selectedRecap?.recap?.next_conversation ?? nextFocus(agent, sessions).focus)
    : '';
  const [focusDraft, setFocusDraft] = useState({
    text: suggestedFocus,
    epoch: agent?.memory_epoch,
  });
  const focusDraftText = focusDraft.epoch === agent?.memory_epoch ? focusDraft.text : '';
  const focus = focusDraftText.trim() || suggestedFocus;
  const [situation, setSituation] = useState(agent?.brief.scenario?.situation ?? '');
  const [rehearsal, setRehearsal] = useState({
    audience: agent?.brief.scenario?.audience ?? '',
    ai_role: agent?.brief.scenario?.ai_role ?? '',
    position: agent?.brief.scenario?.position ?? '',
    event_date: agent?.brief.scenario?.event_date ?? '',
  });
  const [editing, setEditing] = useState(false);
  const [attachments, setAttachments] = useState<AttachmentDraft[]>([]);
  const [pickingAttachment, setPickingAttachment] = useState(false);
  const [notesChoice, setNotesChoice] = useState<{ agentId: string; revision: number } | null>(
    null,
  );
  if (!agent || agent.archived)
    return (
      <Screen>
        <ErrorState
          title="Agent not found"
          detail="Return to Agents and choose an available agent."
          onRetry={() => router.replace('/')}
        />
      </Screen>
    );

  const needsSituation = intention === 'prepare' && !situation.trim();
  const active =
    activeSession && (activeSession.status === 'active' || activeSession.status === 'paused')
      ? activeSession
      : null;
  const voiceIssue = readiness.voice === undefined ? undefined : voiceReadiness(readiness.voice);
  const needsPermission =
    readiness.voice?.localRecognition &&
    (readiness.voice.microphonePermission === 'undetermined' ||
      readiness.voice.speechPermission === 'undetermined');
  const permissionDenied =
    readiness.voice &&
    [readiness.voice.microphonePermission, readiness.voice.speechPermission].some(
      (permission) => permission === 'denied' || permission === 'restricted',
    );
  const useNotes =
    notesChoice?.agentId === agent.id && notesChoice.revision === agent.notes_revision;
  const notesTooLong = useNotes && agent.notes.length > practiceNotesLimit;
  function begin(connection?: PracticeConnection) {
    if (!agent) return;
    const eventDate = rehearsal.event_date.trim() || null;
    if (intention === 'prepare' && !scenarioSchema.shape.event_date.safeParse(eventDate).success) {
      setError('Enter the event date as YYYY-MM-DD or leave it blank.');
      return;
    }
    const result = beginSession({
      agent,
      intention,
      focus,
      minutes,
      situation,
      scenarioDetails: {
        audience: rehearsal.audience.trim() || null,
        ai_role: rehearsal.ai_role.trim() || null,
        position: rehearsal.position.trim() || null,
        event_date: eventDate,
      },
      saveTranscript,
      useNotes,
      attachments,
      ...(connection ? { connection } : {}),
    });
    if (!result.ok) setError(result.error.message);
    else router.push({ pathname: '/sessions/[sessionId]', params: { sessionId: result.value } });
  }
  return (
    <Screen contentStyle={{ gap: 22 }}>
      <View style={layout.spread}>
        <TextAction
          label="Agent Details"
          icon="chevron-left"
          muted
          onPress={() =>
            router.dismissTo({ pathname: '/agents/[agentId]', params: { agentId: agent.id } })
          }
        />
        <Pill label={localStorage ? 'Spoken practice' : 'Voice preview'} dot center />
      </View>
      <Stack style={{ gap: 7 }}>
        <AppText kind="eyebrow" muted>
          Pre-session setup
        </AppText>
        <AppText kind="title">{agent.brief.name}</AppText>
        <AppText muted>{agent.brief.primary_objective}</AppText>
      </Stack>
      <Paper style={{ gap: 20 }}>
        <Stack style={{ gap: 8 }}>
          <View style={[layout.spread, styles.wrap]}>
            <AppText kind="label">Intention</AppText>
            <AppText kind="caption" muted>
              Choose how to practise today
            </AppText>
          </View>
          <IntentionSelector
            value={intention}
            onChange={(value) => {
              setIntention(value);
              setError('');
            }}
          />
        </Stack>
        <Paper tone="soft" style={{ padding: 12, gap: 8, borderWidth: 0 }}>
          <View style={layout.spread}>
            <View style={[layout.inline, styles.grow]}>
              <Icon name="head-question-outline" />
              <AppText kind="label" style={{ color: colors.accent }}>
                {intention === 'prepare' ? 'Scenario focus' : 'Conversation focus'}
              </AppText>
            </View>
            <TextAction
              label={editing ? 'Done' : 'Edit'}
              icon={editing ? 'check' : 'pencil-outline'}
              onPress={() => setEditing((value) => !value)}
            />
          </View>
          {editing || needsSituation ? (
            <Stack>
              {intention === 'prepare' && (
                <Field
                  label="The situation"
                  value={situation}
                  onChangeText={(text) => {
                    setSituation(text);
                    setEditing(true);
                  }}
                  multiline
                  maxLength={1000}
                  placeholder="Explain an index proposal at a team meeting."
                />
              )}
              <Field
                label="Today's focus"
                value={focusDraftText}
                placeholder={suggestedFocus}
                onChangeText={(text) => setFocusDraft({ text, epoch: agent.memory_epoch })}
                multiline
                maxLength={500}
              />
            </Stack>
          ) : (
            <>
              <AppText>{intention === 'prepare' ? situation : focus}</AppText>
              {intention === 'prepare' && (
                <View style={layout.inline}>
                  <Icon name="account-voice" color={colors.secondary} />
                  <AppText kind="caption" muted style={[styles.grow, { fontStyle: 'italic' }]}>
                    Prompt: {focus}
                  </AppText>
                </View>
              )}
            </>
          )}
          {intention === 'prepare' && (
            <Disclosure title="Optional rehearsal details">
              <AppText kind="caption" muted>
                These details apply to this conversation. The event date is context for the AI.
              </AppText>
              {rehearsalFields.map(([key, label, maxLength]) => (
                <Field
                  key={key}
                  label={label}
                  value={rehearsal[key]}
                  maxLength={maxLength}
                  onChangeText={(text) => {
                    setRehearsal((current) => ({ ...current, [key]: text }));
                    setError('');
                  }}
                />
              ))}
            </Disclosure>
          )}
        </Paper>
        <Stack style={{ gap: 8 }}>
          <View style={[layout.spread, styles.wrap]}>
            <AppText kind="label">Target length</AppText>
            <AppText kind="caption" muted>
              Target duration
            </AppText>
          </View>
          <SessionLengthPicker value={minutes} onChange={setMinutes} />
          <View style={layout.inline}>
            <Icon name="timer-outline" color={colors.secondary} />
            <AppText kind="caption" muted style={styles.grow}>
              Conversations wrap up gently around this time.
            </AppText>
          </View>
        </Stack>
        {!active && (
          <ConversationAttachments
            files={attachments}
            onChange={(files) => {
              setAttachments(files);
              setError('');
            }}
            picking={pickingAttachment}
            onPicking={setPickingAttachment}
            disabled={readiness.busy}
            preview={!localStorage}
          />
        )}
        <Stack style={{ gap: 8 }}>
          <View style={layout.inline}>
            <Icon name="shield-check-outline" color={colors.secondary} />
            <AppText kind="eyebrow" muted>
              Privacy &amp; connection
            </AppText>
          </View>
          <Paper tone="soft" style={{ padding: 12, gap: 8, borderWidth: 0 }}>
            <View style={[layout.spread, styles.wrap]}>
              <AppText kind="caption" style={{ fontFamily: fonts.medium }}>
                Destination
              </AppText>
              {!localStorage && <Pill label="No endpoint connected" center />}
            </View>
            {localStorage && (
              <>
                {readiness.endpoint ? (
                  <AppText kind="caption" muted>
                    {readiness.endpoint.destination}
                    {'\n'}
                    {readiness.endpoint.modelId}
                  </AppText>
                ) : (
                  <AppText kind="caption" muted>
                    {readiness.endpoint === undefined
                      ? 'Checking your AI connection…'
                      : 'Review your AI connection to start practice.'}
                  </AppText>
                )}
                {readiness.endpoint !== undefined && (
                  <TextAction
                    label="Manage AI connection"
                    onPress={() => router.push('/connection')}
                  />
                )}
                <AppText kind="caption" muted>
                  The endpoint receives your agent brief, relevant saved recap summaries, and
                  finalized speech as text. Ending a conversation can send available turns for a
                  recap. Your provider may charge for these requests.
                </AppText>
              </>
            )}
            <Rule />
            <View style={layout.spread}>
              <View style={[layout.inline, styles.grow, styles.wrap]}>
                <AppText kind="caption">Save transcript</AppText>
                <Pill
                  label={saveTranscript ? 'On' : 'Off'}
                  tone={saveTranscript ? 'mint' : 'neutral'}
                />
              </View>
              <Switch
                accessibilityLabel="Save full transcript"
                value={saveTranscript}
                onValueChange={setSaveTranscript}
                trackColor={{ false: colors.tag, true: colors.accent }}
              />
            </View>
            {localStorage && (
              <AppText kind="caption" muted>
                Recaps stay on this device. Turn on transcript saving to keep finalized turns with
                the recap.
              </AppText>
            )}
            {localStorage && Boolean(agent.notes) && (
              <>
                <Rule />
                <ToggleRow
                  label="Include agent notes"
                  value={useNotes}
                  onChange={(include) =>
                    setNotesChoice(
                      include ? { agentId: agent.id, revision: agent.notes_revision } : null,
                    )
                  }
                  detail={`Send up to ${practiceNotesLimit.toLocaleString()} characters of notes as reference material.`}
                />
              </>
            )}
          </Paper>
        </Stack>
      </Paper>
      {localStorage && Boolean(voiceIssue) && <Notice title="Voice readiness">{voiceIssue}</Notice>}
      {localStorage && needsPermission && (
        <Action
          label="Allow voice permissions"
          variant="soft"
          disabled={readiness.busy}
          onPress={() => void readiness.authorize()}
        />
      )}
      {localStorage && permissionDenied && (
        <Action
          label="Open iOS Settings"
          variant="soft"
          onPress={() =>
            void Linking.openSettings().catch(() =>
              setError('Open Repartee in iOS Settings to change permissions.'),
            )
          }
        />
      )}
      {notesTooLong && (
        <Notice title="Notes exceed this session’s limit">
          Turn off Include agent notes or shorten the notes before starting.
        </Notice>
      )}
      {Boolean(error || readiness.error) && (
        <Notice title={localStorage ? 'Practice setup' : 'Cannot start this preview'}>
          {error || readiness.error}
        </Notice>
      )}
      <Stack style={{ gap: 8 }}>
        {active ? (
          <Action
            label={localStorage ? 'Return to current conversation' : 'Return to active preview'}
            icon="play-outline"
            pill
            onPress={() => {
              const open = (expired: boolean) =>
                router.navigate({
                  pathname: expired ? '/sessions/[sessionId]/recap' : '/sessions/[sessionId]',
                  params: { sessionId: active.id },
                });
              const time = Date.now();
              if (
                localStorage &&
                practiceLimitReached(active, sessionSeconds(active, activeSince, time), time)
              ) {
                void closePracticeWithRecap(active.id, store, expirePracticeSession, {
                  expired: true,
                }).then((result) => {
                  if (result.ok) open(result.value);
                  else setError(result.error.message);
                });
              } else open(false);
            }}
          />
        ) : (
          <Action
            label="Start spoken conversation"
            icon="microphone-outline"
            pill
            style={{ minHeight: 56 }}
            disabled={
              !focus.trim() ||
              needsSituation ||
              pickingAttachment ||
              Boolean(attachmentProblem(attachments)) ||
              (localStorage &&
                (readiness.busy || !readiness.endpoint || voiceIssue !== null || notesTooLong))
            }
            onPress={() => {
              if (localStorage) void readiness.start(begin);
              else begin();
            }}
          />
        )}
        <AppText kind="caption" muted style={{ textAlign: 'center' }}>
          {localStorage
            ? 'Speech recognition runs on-device. Practice ends after 20 active or 30 total minutes, and a pause expires after 5 minutes.'
            : 'Preview only · No microphone or AI request'}
        </AppText>
      </Stack>
    </Screen>
  );
}

const styles = StyleSheet.create({ grow: { flex: 1, minWidth: 0 }, wrap: { flexWrap: 'wrap' } });
