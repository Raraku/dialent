import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import {
  blockingField,
  draftQuestion,
  fieldOrigin,
  type DraftDetails,
  type DraftEdit,
  type GoalOption,
} from '@/domain/draft-guidance';
import type { DraftMessage } from '@/domain/draft-transcript';
import { reviewedDraftBrief } from '@/domain/reviewed-draft';
import { IntentionSelector } from '@/features/agents/components';
import { BriefReview } from '@/features/agents/brief-review';
import { DraftGuidePanel } from '@/features/agents/draft-guide-panel';
import { DraftDictationControls } from '@/features/agents/draft-dictation-controls';
import { practiceIsOpen, useDraftDictation } from '@/features/agents/use-draft-dictation';
import { useDraftGuide } from '@/features/agents/use-draft-guide';
import { historyGoal } from '@/fixtures/data';
import { approachByIntention, quickGoals, suggestedDraft } from '@/fixtures/goals';
import type { PreviewDraft } from '@/preview/model';
import { usePreview } from '@/preview/store';
import { draftSpeechTextLimit, type DraftSpeechField } from '@/services/voice/draft-dictation';
import { Disclosure, ToggleRow } from '@/ui/controls';
import {
  Action,
  CaptionRow,
  Dot,
  Icon,
  Masthead,
  Paper,
  Pill,
  RoundAction,
  Rule,
  TextAction,
  editorialStyles as layout,
} from '@/ui/editorial';
import { AppText, Field, Notice, Screen, Stack } from '@/ui/primitives';
import { fonts, largeTextScale, useTheme } from '@/ui/theme';

export default function CreateScreen() {
  const { draftId, example } = useLocalSearchParams<{ draftId?: string; example?: string }>();
  const {
    drafts,
    saveGoal,
    publishDraft,
    discardDraft,
    localStorage,
    getSnapshot,
    transcriptDefault,
  } = usePreview();
  const { colors } = useTheme();
  const largeText = useWindowDimensions().fontScale > largeTextScale;
  const initial = drafts.find((draft) => draft.id === draftId);
  const initialGoal =
    initial?.opening_goal ?? quickGoals.find((item) => item.id === example)?.goal ?? '';
  const [goal, setGoal] = useState(initialGoal);
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [details, setDetails] = useState<DraftDetails>(
    initial?.details ?? { ...suggestedDraft(initialGoal), approach: '' },
  );
  const { area, intention, approach } = details;
  const [answer, setAnswer] = useState('');
  const [includeNotes, setIncludeNotes] = useState(false);
  const guide = useDraftGuide(localStorage);
  const dictation = useDraftDictation(localStorage, getSnapshot);
  const captureBusy = dictation.state.phase !== 'idle';
  const practiceOpen = practiceIsOpen(getSnapshot());
  const [savedDraftId, setSavedDraftId] = useState<string | undefined>(draftId);
  const [savedDraftRevision, setSavedDraftRevision] = useState(initial?.revision);
  const [saveTranscript, setSaveTranscript] = useState(
    localStorage && (initial ? Boolean(initial.transcript) : transcriptDefault),
  );
  const [captureStarted, setCaptureStarted] = useState(false);
  const transcript = drafts.find((draft) => draft.id === savedDraftId)?.transcript;
  const [review, setReview] = useState<Pick<
    PreviewDraft,
    'id' | 'revision' | 'opening_goal' | 'notes' | 'details'
  > | null>(null);
  const [showNotes, setShowNotes] = useState(false);
  const [showFields, setShowFields] = useState(false);
  const [showVoiceInfo, setShowVoiceInfo] = useState(false);
  const [voiceMode, setVoiceMode] = useState(localStorage);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const update = (edit: () => void) => {
    guide.cancel();
    void dictation.cancel();
    edit();
    setSaved(false);
    setError('');
  };
  function changeDetail<K extends 'area' | 'objective' | 'intention' | 'approach'>(
    field: K,
    value: DraftDetails[K],
    path: DraftEdit,
  ) {
    update(() =>
      setDetails((current) => ({
        ...current,
        [field]: value,
        edits: [...new Set([...(current.edits ?? []), path])],
      })),
    );
  }

  function editGoal(value: string) {
    if (value === goal) return;
    update(() => {
      setGoal(value);
      setAnswer('');
      setDetails((current) => {
        const edited = current.edits ?? [];
        const seed = suggestedDraft(value);
        if (!current.guidance && !current.selectedGoal) {
          const previousSeed = suggestedDraft(goal);
          return {
            ...current,
            area:
              !edited.includes('knowledge_area') && current.area === previousSeed.area
                ? seed.area
                : current.area,
            intention:
              !edited.includes('default_intention') && current.intention === previousSeed.intention
                ? seed.intention
                : current.intention,
          };
        }
        return {
          area: edited.includes('knowledge_area') ? current.area : seed.area,
          intention: edited.includes('default_intention') ? current.intention : seed.intention,
          approach: edited.includes('approach') ? current.approach : '',
          objective: edited.includes('primary_objective') ? current.objective : undefined,
          edits: edited,
        };
      });
    });
  }

  function editAnswer(value: string) {
    update(() => setAnswer(value));
  }

  function speak(target: DraftSpeechField) {
    if (guide.isRunning() || practiceIsOpen(getSnapshot()) || review) return;
    setCaptureStarted(true);
    void dictation.start(target, target === 'goal' ? editGoal : editAnswer);
  }

  const save = (nextDetails = details, message?: DraftMessage) => {
    if (dictation.isBusy() || guide.isRunning()) return null;
    const result = saveGoal(goal, notes, savedDraftId, nextDetails, savedDraftRevision, {
      saveTranscript,
      ...(message ? { message, reserveReply: true } : {}),
    });
    if (!result.ok) {
      setError(result.error.message);
      return null;
    }
    setSavedDraftId(result.value.id);
    setSavedDraftRevision(result.value.revision);
    setError('');
    return result.value;
  };

  function chooseGoal(option: GoalOption) {
    if (guide.isRunning() || dictation.isBusy()) return;
    const nextDetails: DraftDetails = {
      ...details,
      area: option.knowledge_area,
      objective: option.primary_objective,
      selectedGoal: option,
      edits: details.edits?.filter(
        (field) => field !== 'knowledge_area' && field !== 'primary_objective',
      ),
    };
    const snapshot = save(nextDetails);
    if (!snapshot) return;
    setDetails(nextDetails);
    setAnswer('');
  }

  function requestGuide() {
    if (guide.isRunning() || dictation.isBusy() || practiceIsOpen(getSnapshot()) || !guide.endpoint)
      return;
    const selection = details.selectedGoal;
    const message: DraftMessage =
      selection && details.guidance?.goal_options.length
        ? { kind: 'choice', text: `${selection.knowledge_area} · ${selection.primary_objective}` }
        : answer.trim()
          ? { kind: 'answer', text: answer }
          : { kind: 'goal', text: goal };
    const snapshot = save(details, message);
    if (!snapshot) return;
    const { id, revision, opening_goal: openingGoal, notes: savedNotes } = snapshot;
    setSaved(false);
    void guide.run(
      { id, revision },
      {
        openingGoal,
        details,
        revision,
        ...(includeNotes ? { notes: savedNotes } : {}),
        ...(answer.trim() ? { answer } : {}),
      },
      (generated) => {
        const question = draftQuestion(generated.guidance);
        const result = saveGoal(
          openingGoal,
          savedNotes,
          id,
          generated,
          revision,
          question ? { message: { kind: 'question', text: question } } : undefined,
        );
        if (!result.ok) {
          setError(result.error.message);
          return;
        }
        setDetails(generated);
        setSavedDraftRevision(result.value.revision);
        setAnswer('');
      },
    );
  }
  const refine = () => {
    setReview(null);
    setShowFields(true);
    setSaved(false);
    setError('');
  };
  const startReview = () => {
    if (dictation.isBusy() || guide.isRunning()) return;
    if (!reviewedDraftBrief(goal, details)) {
      const blocking = blockingField(details);
      setError(
        blocking === 'goal_selection'
          ? 'Choose one goal to work on before review.'
          : blocking === 'primary_objective'
            ? 'Clarify what you want this agent to help you do.'
            : area.trim()
              ? 'Add a purpose of up to 2,000 characters.'
              : 'Add a knowledge area to give this agent a topic.',
      );
      setShowFields(true);
      return;
    }
    const snapshot = save();
    if (snapshot) {
      const { id, revision, opening_goal, notes: savedNotes, details: savedDetails } = snapshot;
      setSaved(false);
      setReview({
        id,
        revision,
        opening_goal,
        notes: savedNotes,
        ...(savedDetails ? { details: savedDetails } : {}),
      });
    }
  };

  const goHome = () => {
    guide.cancel();
    void dictation.cancel();
    router.dismissTo('/');
  };
  if (savedDraftId && !drafts.some((draft) => draft.id === savedDraftId)) {
    return (
      <>
        <Masthead title="Agent Creation Draft" onBack={goHome} />
        <Screen>
          <Notice title="Draft unavailable">
            This draft may have expired or been removed. Start a new draft from Agents.
          </Notice>
          <Action label="Back to Agents" onPress={goHome} />
        </Screen>
      </>
    );
  }

  const reviewedBrief = review && reviewedDraftBrief(review.opening_goal, review.details);
  if (review && reviewedBrief) {
    return (
      <>
        <Masthead title="Review Agent Brief" onBack={refine} focusTitle />
        <Screen key="review" contentStyle={{ gap: 20 }}>
          <BriefReview
            brief={reviewedBrief}
            draftDetails={review.details}
            notes={review.notes}
            error={error}
            saved={saved}
            localStorage={localStorage}
            onRefine={refine}
            onSave={() => setSaved(true)}
            onCreate={() => {
              const result = publishDraft(review.id, review.revision);
              if (!result.ok) setError(result.error.message);
              else
                router.replace({
                  pathname: '/agents/[agentId]',
                  params: { agentId: result.value.id },
                });
            }}
          />
        </Screen>
      </>
    );
  }

  const discard = () => {
    if (!savedDraftId || savedDraftRevision === undefined) return;
    Alert.alert('Discard this draft?', 'This removes the saved draft and its setup transcript.', [
      { text: 'Keep draft', style: 'cancel' },
      {
        text: 'Discard draft',
        style: 'destructive',
        onPress: () => {
          const result = discardDraft(savedDraftId, savedDraftRevision);
          if (result.ok) goHome();
          else setError(result.error.message);
        },
      },
    ]);
  };
  const purpose = details.objective ?? goal;
  return (
    <>
      <Masthead title="Agent Creation Draft" onBack={goHome} />
      <Screen key="discovery" contentStyle={{ gap: 20 }}>
        <View style={[layout.spread, styles.wrap]}>
          <TextAction label="Agents" icon="chevron-left" muted onPress={goHome} />
          <View style={[layout.inline, styles.wrap]}>
            {!largeText && <Pill label="Discovery" dot center />}
            <Action
              label="Save draft"
              small
              pill
              variant="soft"
              disabled={!goal.trim() || guide.pending || captureBusy}
              onPress={() => {
                if (save()) setSaved(true);
              }}
            />
          </View>
        </View>
        {saved && (
          <Notice title="Draft saved">
            {localStorage
              ? 'Resume your goal and notes from Agents on this device.'
              : 'Resume your goal and notes from Agents in this preview.'}
          </Notice>
        )}
        {initial && !saved && (
          <Notice title="Draft resumed">
            Your saved goal, notes, and suggestions are available. Enter any unsent answer again.
          </Notice>
        )}
        <Stack style={{ gap: 6 }}>
          <AppText kind="eyebrow" muted>
            {goal.trim() ? 'Step 2 of 3 · Intent & context' : 'Step 1 of 3 · Your goal'}
          </AppText>
          <AppText kind="title">
            {goal === historyGoal
              ? 'What would you like these history conversations to help you discuss?'
              : 'What would you like these conversations to help you do?'}
          </AppText>
          <AppText muted>
            Start with what you want to understand, keep fresh, or prepare to say.
          </AppText>
          {localStorage && (
            <AppText kind="caption" muted>
              Saved drafts keep your goal, notes, and brief on this device.
            </AppText>
          )}
        </Stack>
        <Paper style={{ padding: 16 }}>
          <View style={[layout.spread, styles.wrap]}>
            <View
              style={[
                layout.inline,
                styles.wrap,
                styles.modePicker,
                { backgroundColor: colors.inset },
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={localStorage ? 'Voice input' : 'About voice input'}
                accessibilityState={localStorage ? { selected: voiceMode } : undefined}
                onPress={() => {
                  if (localStorage) setVoiceMode(true);
                  else setShowVoiceInfo((current) => !current);
                }}
                style={[
                  styles.mode,
                  localStorage && voiceMode && { backgroundColor: colors.surface },
                ]}
              >
                <Icon
                  name="microphone-outline"
                  color={localStorage && voiceMode ? colors.accent : colors.secondary}
                />
                <AppText kind="caption" muted={!localStorage || !voiceMode}>
                  Voice
                </AppText>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Text input"
                accessibilityState={{ selected: !voiceMode }}
                onPress={() => {
                  setVoiceMode(false);
                  setShowVoiceInfo(false);
                  void dictation.cancel();
                }}
                style={[styles.mode, !voiceMode && { backgroundColor: colors.surface }]}
              >
                <Icon
                  name="text-box-edit-outline"
                  color={voiceMode ? colors.secondary : colors.accent}
                />
                <AppText
                  kind="caption"
                  style={{
                    color: voiceMode ? colors.secondary : colors.accent,
                    fontFamily: fonts.semibold,
                  }}
                >
                  Text
                </AppText>
              </Pressable>
            </View>
            <View style={layout.inline}>
              <Icon name="lock-outline" size={16} />
              <AppText kind="caption" muted>
                {localStorage ? 'Local draft' : 'In this preview'}
              </AppText>
            </View>
          </View>
          {showVoiceInfo && (
            <Notice title="Voice input is unavailable in this preview">
              Type your goal to continue.
            </Notice>
          )}
          <Field
            label="Your goal"
            hideLabel
            placeholder="I’d like to discuss…"
            value={goal}
            onChangeText={editGoal}
            multiline
            maxLength={draftSpeechTextLimit}
            editable={!captureBusy}
            style={{ backgroundColor: colors.soft, borderColor: colors.soft, minHeight: 96 }}
          />
          {localStorage && (
            <ToggleRow
              label="Save setup transcript"
              value={saveTranscript}
              onChange={setSaveTranscript}
              disabled={Boolean(savedDraftId) || captureStarted || captureBusy || guide.pending}
              detail="Keep submitted setup text and the guide’s questions on this device until you create the agent, discard the draft, or it expires. Choose before starting setup."
            />
          )}
          {localStorage && voiceMode && (
            <>
              <AppText kind="caption" muted>
                Speech is transcribed on this device.
              </AppText>
              <DraftDictationControls
                dictation={dictation}
                target="goal"
                existingText={Boolean(goal.trim())}
                disabled={guide.pending}
                practiceOpen={practiceOpen}
                onStart={() => speak('goal')}
              />
            </>
          )}
        </Paper>
        {transcript && transcript.length > 0 && (
          <Paper>
            <Disclosure title="Saved setup transcript">
              {transcript.map(({ kind, text }, index) => (
                <Stack key={index} style={{ gap: 4 }}>
                  <AppText kind="label">{kind === 'question' ? 'Setup guide' : 'You'}</AppText>
                  <AppText selectable>{text}</AppText>
                </Stack>
              ))}
            </Disclosure>
          </Paper>
        )}
        {localStorage && Boolean(goal.trim()) && (
          <DraftGuidePanel
            details={details}
            endpoint={guide.endpoint}
            pending={guide.pending}
            error={guide.error}
            answer={answer}
            onAnswer={editAnswer}
            includeNotes={includeNotes}
            hasNotes={Boolean(notes.trim())}
            onIncludeNotes={setIncludeNotes}
            onConnect={() => {
              if (save()) router.push('/connection');
            }}
            onRequest={requestGuide}
            onChoose={chooseGoal}
            onCancel={guide.cancel}
            captureBusy={captureBusy}
            practiceOpen={practiceOpen}
            answerVoice={
              <DraftDictationControls
                dictation={dictation}
                target="answer"
                existingText={Boolean(answer.trim())}
                disabled={guide.pending}
                practiceOpen={practiceOpen}
                onStart={() => speak('answer')}
              />
            }
          />
        )}
        <Paper style={{ padding: 16, gap: 12 }}>
          <View style={[layout.spread, styles.wrap]}>
            <View style={[layout.inline, styles.draftLabel]}>
              <Dot />
              <AppText kind="subheading" style={styles.shrink}>
                Your agent so far
              </AppText>
            </View>
            <Pill label="Draft" tone="mint" center />
          </View>
          <View style={layout.micro}>
            <CaptionRow
              title="Knowledge area"
              detail={
                area.trim() ? fieldOrigin(details, 'knowledge_area', 'Selected') : 'To clarify'
              }
            />
            <AppText>{area.trim() || 'What topic should this agent focus on?'}</AppText>
          </View>
          <Rule />
          <View style={layout.micro}>
            <CaptionRow
              title="Purpose"
              detail={
                purpose.trim() ? fieldOrigin(details, 'primary_objective', 'Stated') : 'To clarify'
              }
            />
            <AppText>
              {purpose.trim() || 'Add what you want to get out of these conversations.'}
            </AppText>
          </View>
          <Rule />
          <View style={layout.micro}>
            <CaptionRow
              title={approach.trim() ? 'Conversation approach' : 'Suggested approach'}
              detail={fieldOrigin(details, 'approach', approach.trim() ? 'Stated' : 'Suggested')}
            />
            <AppText>{approach.trim() || approachByIntention[intention]}</AppText>
          </View>
          <Rule />
          <View style={layout.spread}>
            <View style={styles.intentionLabel}>
              <AppText kind="eyebrow" muted>
                Default intention
              </AppText>
              <AppText kind="label" style={{ textTransform: 'capitalize' }}>
                {intention}
              </AppText>
            </View>
            <RoundAction
              label="Edit draft details"
              icon="tune"
              onPress={() => setShowFields((current) => !current)}
            />
          </View>
          {showFields && (
            <Stack>
              <Field
                label="Knowledge area"
                value={area}
                onChangeText={(value) => changeDetail('area', value, 'knowledge_area')}
                maxLength={500}
                placeholder="e.g. West African empires"
              />
              {localStorage && (
                <Field
                  label="Purpose"
                  value={purpose}
                  onChangeText={(value) => changeDetail('objective', value, 'primary_objective')}
                  multiline
                  maxLength={2000}
                />
              )}
              <Field
                label="Conversation approach"
                value={approach}
                onChangeText={(value) => changeDetail('approach', value, 'approach')}
                placeholder={approachByIntention[intention]}
                multiline
                maxLength={200}
              />
              <IntentionSelector
                value={intention}
                onChange={(value) => changeDetail('intention', value, 'default_intention')}
              />
              {details.guidance && blockingField(details) === 'goal_selection' && (
                <TextAction
                  label="Choose a goal manually"
                  onPress={() => {
                    update(() =>
                      setDetails((current) => ({
                        ...current,
                        guidance: undefined,
                        draftingModel: undefined,
                        selectedGoal: undefined,
                        area: '',
                        objective: '',
                      })),
                    );
                  }}
                />
              )}
            </Stack>
          )}
        </Paper>
        <Paper style={{ padding: 0, gap: 0 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add reference notes (optional)"
            accessibilityState={{ expanded: showNotes }}
            aria-expanded={showNotes}
            onPress={() => setShowNotes((current) => !current)}
            style={styles.notesToggle}
          >
            <Icon name="plus-circle-outline" size={20} />
            <AppText kind="label" style={{ flex: 1 }}>
              Add reference notes{' '}
              <AppText kind="caption" muted>
                (optional)
              </AppText>
            </AppText>
            <Icon name={showNotes ? 'chevron-up' : 'chevron-down'} color={colors.secondary} />
          </Pressable>
          {showNotes && (
            <View style={{ padding: 16, paddingTop: 0 }}>
              <Field
                label="Reference notes"
                hideLabel
                value={notes}
                onChangeText={(value) => update(() => setNotes(value))}
                placeholder="Paste examples, terms, or context…"
                multiline
                maxLength={20_000}
              />
            </View>
          )}
        </Paper>
        {Boolean(error) && <Notice title="Check your draft">{error}</Notice>}
        <Stack style={{ gap: 8 }}>
          <Action
            label="Review agent"
            onPress={startReview}
            disabled={!goal.trim() || guide.pending || captureBusy}
            trailing={<Icon name="arrow-right" color={colors.onAccent} />}
          />
          <Action label="Continue refining" variant="soft" onPress={() => setShowFields(true)} />
          {localStorage && savedDraftId && (
            <TextAction label="Discard draft" onPress={discard} muted />
          )}
          <View style={[layout.inline, { justifyContent: 'center', marginTop: 4 }]}>
            <Icon name="lock-outline" color={colors.secondary} size={16} />
            <AppText kind="caption" muted>
              {localStorage
                ? 'Drafts saved on this device'
                : 'Preview data in memory · Transcripts off by default'}
            </AppText>
          </View>
        </Stack>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { flexWrap: 'wrap' },
  shrink: { flexShrink: 1 },
  draftLabel: { maxWidth: '100%', flexShrink: 1 },
  intentionLabel: { flex: 1, minWidth: 0 },
  modePicker: { padding: 4, borderRadius: 999, gap: 2 },
  mode: {
    minHeight: 48,
    paddingHorizontal: 10,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    borderRadius: 999,
  },
  notesToggle: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});
