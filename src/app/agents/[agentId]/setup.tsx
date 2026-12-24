import { useCallback, useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IntentionSelector, SessionLengthPicker } from '@/features/agents/components';
import { intentionSchema, type Intention, type PracticeConnection } from '@/domain/contracts';
import { nextFocus } from '@/domain/continuity';
import { pathForAgent } from '@/domain/paths';
import { usePreview } from '@/preview/store';
import { usePracticeSetup } from '@/features/conversations/use-practice-setup';
import { voiceBridge } from '@/services/voice/native';
import {
  ConversationAttachments,
  type AttachmentDraft,
} from '@/features/conversations/conversation-attachments';
import { closePracticeWithRecap, sessionSeconds } from '@/features/conversations/practice-runtime';
import { practiceLimitReached } from '@/services/practice/limits';
import { recognitionPermissions, voiceReadiness } from '@/services/voice/readiness';
import { practiceNotesLimit } from '@/services/practice/context';
import { attachmentProblem } from '@/services/practice/attachments';
import { ToggleRow } from '@/ui/controls';
import { AppText, Button, Field, Notice, Stack } from '@/ui/primitives';
import { CircleButton, Symbol, TextLink, pageStyles } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';
const descriptions = {
  build: 'Explore the ideas together, with explanations when useful.',
  refresh: 'Bring familiar ideas back to mind and revisit earlier discussion.',
  prepare: 'Practise the situation with relevant questions and follow-ups.',
};
export default function SetupScreen() {
  const { agentId, mode, duration, recapId, start } = useLocalSearchParams<{
    agentId: string;
    mode?: string;
    duration?: string;
    recapId?: string;
    start?: string;
  }>();
  const store = usePreview();
  const readiness = usePracticeSetup(store.localStorage);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const agent = store.agents.find((item) => item.id === agentId);
  const moduleMinutes = agent ? pathForAgent(store.paths, agent.id)?.module.minutes : undefined;
  const requested = intentionSchema.safeParse(mode);
  const recap = store.sessions.find(
    (item) =>
      item.id === recapId &&
      item.agent_id === agent?.id &&
      item.memory_epoch === agent.memory_epoch,
  );
  const [intention, setIntention] = useState<Intention>(
    requested.success ? requested.data : (agent?.brief.default_intention ?? 'build'),
  );
  const [minutes, setMinutes] = useState<5 | 10 | 15>(
    duration === '5' ? 5 : duration === '15' ? 15 : duration === '10' ? 10 : (moduleMinutes ?? 10),
  );
  const suggested = agent
    ? (recap?.recap?.next_conversation ?? nextFocus(agent, store.sessions).focus)
    : '';
  const [focus, setFocus] = useState(suggested);
  const [situation, setSituation] = useState(agent?.brief.scenario?.situation ?? '');
  const [editing, setEditing] = useState(false);
  const [editingSituation, setEditingSituation] = useState(false);
  const [options, setOptions] = useState(false);
  const [saveTranscript, setSaveTranscript] = useState(store.transcriptDefault);
  const [includeNotes, setIncludeNotes] = useState(
    Boolean(agent?.notes && agent.notes.length <= practiceNotesLimit),
  );
  const [error, setError] = useState('');
  const [attachments, setAttachments] = useState<AttachmentDraft[]>([]);
  const [pickingAttachment, setPickingAttachment] = useState(false);
  const attempted = useRef(false);
  const chooseProvider = () => {
    attempted.current = true;
    router.push({ pathname: '/connection', params: { from: 'practice' } });
  };
  const active =
    store.activeSession && ['active', 'paused'].includes(store.activeSession.status)
      ? store.activeSession
      : null;
  const voiceIssue = readiness.voice === undefined ? undefined : voiceReadiness(readiness.voice);
  const needsPermission =
    (readiness.voice?.localRecognition || readiness.voice?.recognitionSource === 'cloud') &&
    recognitionPermissions(readiness.voice).includes('undetermined');
  const denied =
    readiness.voice &&
    recognitionPermissions(readiness.voice).some(
      (value) => value === 'denied' || value === 'restricted',
    );
  const needsSituation = intention === 'prepare' && !situation.trim();
  const notesTooLong = includeNotes && (agent?.notes.length ?? 0) > practiceNotesLimit;
  const canStart = Boolean(
    agent &&
    !agent.archived &&
    focus.trim() &&
    !needsSituation &&
    !active &&
    !notesTooLong &&
    !pickingAttachment &&
    !attachmentProblem(attachments) &&
    (!store.localStorage || (!readiness.busy && readiness.endpoint && voiceIssue === null)),
  );
  const begin = useCallback(
    (connection?: PracticeConnection) => {
      if (!agent) return;
      const result = store.beginSession({
        agent,
        intention,
        focus: focus.trim(),
        minutes,
        situation,
        saveTranscript,
        useNotes: includeNotes,
        attachments,
        ...(connection ? { connection } : {}),
      });
      if (!result.ok) setError(result.error.message);
      else
        router.replace({ pathname: '/sessions/[sessionId]', params: { sessionId: result.value } });
    },
    [agent, store, intention, focus, minutes, situation, saveTranscript, includeNotes, attachments],
  );
  useEffect(() => {
    if (start !== '1' || attempted.current) return;
    // A first-time permission or setup step should never start audio on return.
    if (store.localStorage && (readiness.endpoint === undefined || readiness.voice === undefined))
      return;
    if (!canStart) {
      attempted.current = true;
      return;
    }
    attempted.current = true;
    void Promise.resolve().then(() => {
      if (store.localStorage) void readiness.start(begin);
      else begin();
    });
  }, [start, canStart, readiness, store.localStorage, begin]);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  async function returnToActive() {
    if (!active) return;
    const expired =
      store.localStorage &&
      practiceLimitReached(
        active,
        sessionSeconds(active, store.activeSince, Date.now()),
        Date.now(),
      );
    if (expired) {
      const result = await closePracticeWithRecap(active.id, store, store.expirePracticeSession, {
        expired: true,
      });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
    }
    router.replace({
      pathname: expired ? '/sessions/[sessionId]/recap' : '/sessions/[sessionId]',
      params: { sessionId: active.id },
    });
  }
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss setup backdrop"
        onPress={close}
        style={StyleSheet.absoluteFill}
      />
      <View
        accessibilityViewIsModal
        style={{
          maxHeight: '92%',
          backgroundColor: colors.surface,
          borderTopLeftRadius: 30,
          borderTopRightRadius: 30,
          paddingTop: 10,
          paddingBottom: Math.max(insets.bottom, 24),
        }}
      >
        <View
          style={{ height: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 4 }}
        >
          <View
            style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: colors.outline }}
          />
          <View style={{ position: 'absolute', right: 16, top: -4 }}>
            <CircleButton icon="close" label="Close conversation setup" onPress={close} />
          </View>
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ paddingHorizontal: 24, gap: 22 }}
        >
          {!agent || agent.archived ? (
            <>
              <AppText kind="heading">This agent isn’t available.</AppText>
              <Button label="Back to your agents" onPress={() => router.replace('/')} />
            </>
          ) : (
            <>
              <Stack style={{ gap: 6 }}>
                <AppText kind="caption" muted>
                  Today’s focus
                </AppText>
                {editing ? (
                  <Field
                    label="Today's focus"
                    hideLabel
                    value={focus}
                    onChangeText={setFocus}
                    multiline
                    maxLength={500}
                  />
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Edit today's focus"
                    onPress={() => setEditing(true)}
                    style={pageStyles.spread}
                  >
                    <AppText kind="subheading" style={{ flex: 1 }}>
                      {focus}
                    </AppText>
                    <Symbol name="pencil" size={17} color={colors.secondary} />
                  </Pressable>
                )}
              </Stack>
              <Stack style={{ gap: 10 }}>
                <IntentionSelector
                  value={intention}
                  onChange={(value) => {
                    setIntention(value);
                    setError('');
                  }}
                />
                <AppText kind="caption" muted>
                  {descriptions[intention]}
                </AppText>
              </Stack>
              {intention === 'prepare' && (
                <View
                  style={{
                    backgroundColor: colors.canvas,
                    borderColor: colors.border,
                    borderWidth: 1,
                    borderRadius: 16,
                    padding: 16,
                    gap: 6,
                  }}
                >
                  <View style={pageStyles.spread}>
                    <AppText kind="caption" muted>
                      The situation
                    </AppText>
                    <TextLink
                      label={editingSituation ? 'Done' : 'Edit'}
                      onPress={() => setEditingSituation((value) => !value)}
                    />
                  </View>
                  {editingSituation || needsSituation ? (
                    <Field
                      label="The situation"
                      hideLabel
                      value={situation}
                      onChangeText={setSituation}
                      multiline
                      maxLength={1000}
                      placeholder="A panel discussion. The partner plays a skeptical panelist."
                    />
                  ) : (
                    <AppText>{situation}</AppText>
                  )}
                </View>
              )}
              <View style={[pageStyles.spread, { flexWrap: 'wrap' }]}>
                <AppText>Length</AppText>
                <SessionLengthPicker value={minutes} onChange={setMinutes} />
              </View>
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
                  preview={!store.localStorage}
                />
              )}
              {store.localStorage && !store.sessions.length && !active && (
                <AppText muted>
                  Your partner speaks first. Talk when you’re ready. You can interrupt, pause or end
                  at any time. A recap can be saved even with transcripts off.
                </AppText>
              )}
              {store.localStorage && Boolean(voiceIssue) && (
                <Notice title={denied ? 'Conversations need the microphone.' : 'Before you speak'}>
                  {denied
                    ? 'Microphone or speech access is off for Dialent. You can still create and edit agents by typing.'
                    : voiceIssue}
                </Notice>
              )}
              {store.localStorage && readiness.voice?.recognitionNeedsDownload && (
                <TextLink
                  label="Open recognition settings"
                  onPress={() => router.push('/settings/recognition')}
                />
              )}
              {store.localStorage && needsPermission && !denied && (
                <>
                  <AppText kind="caption" muted>
                    {readiness.voice?.recognitionSource === 'cloud'
                      ? 'Your speaking turns go to your selected recognition provider for transcription. Your finished words and agent context go to your AI provider.'
                      : 'Apple transcribes speech on this phone. Your finished words and agent context go to your AI provider.'}
                  </AppText>
                  <Button
                    label={
                      readiness.voice?.recognitionSource === 'cloud'
                        ? 'Allow Microphone'
                        : 'Allow Microphone & Speech'
                    }
                    busy={readiness.busy}
                    onPress={() => void readiness.authorize()}
                  />
                </>
              )}
              {store.localStorage && denied && (
                <TextLink
                  label="Open iOS Settings"
                  onPress={() =>
                    void Linking.openSettings().catch(() =>
                      setError('Open Dialent in iOS Settings to manage permissions.'),
                    )
                  }
                />
              )}
              {store.localStorage && readiness.endpoint === null && (
                <Button label="Choose AI provider" onPress={chooseProvider} />
              )}
              {Boolean(error || readiness.error) && (
                <Notice title="Conversation setup">{error || readiness.error}</Notice>
              )}
              {notesTooLong && (
                <Notice title="Notes are too long">
                  Shorten the notes or turn off Include agent notes before starting.
                </Notice>
              )}
              {!active && store.localStorage && voiceBridge?.startConversationAudio && (
                <AppText kind="caption" muted>
                  Conversation audio stays active when you lock your iPhone. Use Mute, Pause, or End
                  to turn off the microphone.
                </AppText>
              )}
              {active ? (
                <Button
                  label="Return to current conversation"
                  onPress={() => void returnToActive()}
                />
              ) : (
                <Button
                  label={intention === 'prepare' ? 'Start rehearsal' : 'Start conversation'}
                  disabled={!canStart}
                  busy={readiness.busy}
                  onPress={() => {
                    if (store.localStorage) void readiness.start(begin);
                    else begin();
                  }}
                />
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Change connection and transcript options"
                onPress={() => setOptions((value) => !value)}
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: 6,
                  minHeight: 44,
                }}
              >
                <Symbol name="lock-closed-outline" size={14} color={colors.secondary} />
                <AppText kind="caption" muted>
                  {readiness.endpoint?.modelId ??
                    (store.localStorage ? 'AI connection' : 'Preview')}{' '}
                  · Transcript {saveTranscript ? 'on' : 'off'} ·
                </AppText>
                <AppText kind="caption" style={{ color: colors.accent }}>
                  Change
                </AppText>
              </Pressable>
              {options && (
                <Stack>
                  <AppText kind="caption" muted>
                    {readiness.endpoint?.destination ?? 'No endpoint connected'}
                  </AppText>
                  <TextLink label="Manage AI connection" onPress={chooseProvider} />
                  <ToggleRow
                    label="Save full transcript"
                    value={saveTranscript}
                    onChange={setSaveTranscript}
                    detail="Keep finished turns with the recap on this phone."
                  />
                  {Boolean(agent.notes) && (
                    <ToggleRow
                      label="Include agent notes"
                      value={includeNotes}
                      onChange={setIncludeNotes}
                      detail={`Send up to ${practiceNotesLimit.toLocaleString()} characters as reference material.`}
                    />
                  )}
                </Stack>
              )}
            </>
          )}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}
