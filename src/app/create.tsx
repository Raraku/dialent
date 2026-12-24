import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { savedAttachmentsSchema } from '@/domain/attachments';
import {
  blockingField,
  draftQuestion,
  type DraftDetails,
  type DraftEdit,
  type GoalOption,
} from '@/domain/draft-guidance';
import type { DraftMessage } from '@/domain/draft-transcript';
import type { PathPlan } from '@/domain/paths';
import { reviewedDraftBrief } from '@/domain/reviewed-draft';
import { IntentionSelector } from '@/features/agents/components';
import { BriefReview } from '@/features/agents/brief-review';
import { DraftGuidePanel } from '@/features/agents/draft-guide-panel';
import { DraftDictationControls } from '@/features/agents/draft-dictation-controls';
import { practiceIsOpen, useDraftDictation } from '@/features/agents/use-draft-dictation';
import { useDraftGuide } from '@/features/agents/use-draft-guide';
import {
  ConversationAttachments,
  type AttachmentDraft,
} from '@/features/conversations/conversation-attachments';
import { PathOffer, PathReview } from '@/features/paths/path-review';
import { approachByIntention, quickGoals, suggestedDraft } from '@/fixtures/goals';
import { fourierPath } from '@/fixtures/paths';
import type { PreviewDraft } from '@/preview/model';
import { usePreview } from '@/preview/store';
import { draftSpeechTextLimit, type DraftSpeechField } from '@/services/voice/draft-dictation';
import { ToggleRow } from '@/ui/controls';
import { AppText, Button, Field, Notice, Screen, Stack } from '@/ui/primitives';
import {
  CircleButton,
  Group,
  ListRow,
  MissingRecord,
  PageHeader,
  Symbol,
  TextLink,
} from '@/ui/repartee';
import { useTheme } from '@/ui/theme';

export default function CreateScreen() {
  const {
    draftId,
    example,
    goal: suppliedGoal,
  } = useLocalSearchParams<{ draftId?: string; example?: string; goal?: string }>();
  const {
    drafts,
    saveGoal,
    publishDraft,
    publishPath,
    localStorage,
    getSnapshot,
    transcriptDefault,
  } = usePreview();
  const { colors } = useTheme();
  const initial = drafts.find((draft) => draft.id === draftId);
  const initialGoal =
    initial?.opening_goal ??
    suppliedGoal ??
    quickGoals.find((item) => item.id === example)?.goal ??
    '';
  const [goal, setGoal] = useState(initialGoal);
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [files, setFiles] = useState<AttachmentDraft[]>(() =>
    (initial?.details?.attachments ?? []).map((file, index) => ({ ...file, id: index + 1 })),
  );
  const [pickingFile, setPickingFile] = useState(false);
  const [details, setDetails] = useState<DraftDetails>(
    initial?.details ?? { ...suggestedDraft(initialGoal), approach: '' },
  );
  const { area, intention, approach } = details;
  const [answer, setAnswer] = useState('');
  const [thread, setThread] = useState<DraftMessage[]>(
    initial?.transcript ? [...initial.transcript] : [],
  );
  const [includeNotes, setIncludeNotes] = useState(false);
  const [includeAttachments, setIncludeAttachments] = useState(false);
  const guide = useDraftGuide(localStorage);
  const dictation = useDraftDictation(localStorage, getSnapshot);
  const captureBusy = dictation.state.phase !== 'idle' || pickingFile;
  const practiceOpen = practiceIsOpen(getSnapshot());
  const [savedDraftId, setSavedDraftId] = useState<string | undefined>(draftId);
  const [savedDraftRevision, setSavedDraftRevision] = useState(initial?.revision);
  const [saveTranscript, setSaveTranscript] = useState(
    localStorage && (initial ? Boolean(initial.transcript) : transcriptDefault),
  );
  const [captureStarted, setCaptureStarted] = useState(false);
  const [review, setReview] = useState<Pick<
    PreviewDraft,
    'id' | 'revision' | 'opening_goal' | 'notes' | 'details'
  > | null>(null);
  const [pathReviewOpen, setPathReviewOpen] = useState(Boolean(initial?.details?.pathReview));
  const [refiningPath, setRefiningPath] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [showBriefDetails, setShowBriefDetails] = useState(false);
  const [voiceMode, setVoiceMode] = useState(!initialGoal);
  const [started, setStarted] = useState(
    Boolean(initial?.details?.guidance || initial?.details?.pathReview),
  );
  const [splitGoals, setSplitGoals] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const navigation = useNavigation();
  const dirty = useRef(Boolean(!initial && initialGoal));
  const update = (edit: () => void) => {
    dirty.current = true;
    guide.cancel();
    void dictation.cancel();
    edit();
    setSaved(false);
    setError('');
  };
  function changeDetail<
    K extends 'name' | 'area' | 'objective' | 'intention' | 'approach' | 'focus',
  >(field: K, value: DraftDetails[K], path: DraftEdit) {
    update(() =>
      setDetails((current) => ({
        ...current,
        [field]: value,
        edits:
          field === 'focus' && !value?.trim()
            ? (current.edits ?? []).filter((item) => item !== path)
            : [...new Set([...(current.edits ?? []), path])],
      })),
    );
  }

  function editGoal(value: string) {
    if (value === goal) return;
    update(() => {
      setGoal(value);
      setShowBriefDetails(false);
      setThread([]);
      setAnswer('');
      setDetails((current) => {
        const edited = current.edits ?? [];
        const seed = suggestedDraft(value);
        if (
          !current.guidance &&
          !current.selectedGoal &&
          !current.pathReview &&
          !current.keepOneAgent
        ) {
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
          name: edited.includes('name') ? current.name : undefined,
          area: edited.includes('knowledge_area') ? current.area : seed.area,
          intention: edited.includes('default_intention') ? current.intention : seed.intention,
          approach: edited.includes('approach') ? current.approach : '',
          focus: edited.includes('first_conversation.focus') ? current.focus : undefined,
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
    if (
      guide.isRunning() ||
      pickingFile ||
      practiceIsOpen(getSnapshot()) ||
      review ||
      pathReviewOpen
    )
      return;
    if (dirty.current && goal.trim() && !save()) return;
    setCaptureStarted(true);
    void dictation.start(target, target === 'goal' ? editGoal : editAnswer);
  }

  const save = (nextDetails = details, message?: DraftMessage) => {
    if (dictation.isBusy() || guide.isRunning() || pickingFile) return null;
    const attachments = savedAttachmentsSchema.safeParse(
      files.map(({ name, text, excerpt }) => ({ name, text, excerpt })),
    );
    if (!attachments.success) {
      setShowNotes(true);
      setError('Give each attachment some text or remove it.');
      return null;
    }
    const { attachments: _previousAttachments, ...draftFields } = nextDetails;
    const result = saveGoal(
      goal,
      notes,
      savedDraftId,
      { ...draftFields, ...(attachments.data.length ? { attachments: attachments.data } : {}) },
      savedDraftRevision,
      {
        saveTranscript,
        ...(message ? { message, reserveReply: true } : {}),
      },
    );
    if (!result.ok) {
      setError(result.error.message);
      return null;
    }
    dirty.current = false;
    setSavedDraftId(result.value.id);
    setSavedDraftRevision(result.value.revision);
    setError('');
    return result.value;
  };

  // Only persist edited fields. Partial speech and unsent answers stay out of the draft.
  const saveOnExit = useEffectEvent(() => {
    if (dirty.current && goal.trim() && !review && !pathReviewOpen) save();
  });
  useEffect(() => {
    const background = AppState.addEventListener('change', (state) => {
      if (state === 'background' && navigation.isFocused()) saveOnExit();
    });
    return () => {
      if (!getSnapshot().resetPending) saveOnExit();
      background.remove();
    };
  }, [navigation, getSnapshot]);

  function connect() {
    if (save()) router.push({ pathname: '/connection', params: { from: 'draft' } });
  }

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
    if (!splitGoals) {
      for (const other of details.guidance?.goal_options ?? []) {
        if (
          other.primary_objective === option.primary_objective &&
          other.knowledge_area === option.knowledge_area
        )
          continue;
        if (
          getSnapshot().drafts.some(
            (draft) =>
              draft.opening_goal === other.primary_objective &&
              draft.details?.area === other.knowledge_area,
          )
        )
          continue;
        const saved = saveGoal(other.primary_objective, notes, undefined, {
          area: other.knowledge_area,
          objective: other.primary_objective,
          intention,
          approach: '',
        });
        if (!saved.ok) {
          setError(saved.error.message);
          return;
        }
      }
      setSplitGoals(true);
    }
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
    setStarted(true);
    setThread((current) => [...current, message]);
    void guide.run(
      { id, revision },
      {
        openingGoal,
        details: snapshot.details ?? details,
        revision,
        includeAttachments,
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
        if (question) setThread((current) => [...current, { kind: 'question', text: question }]);
        setSavedDraftRevision(result.value.revision);
        setAnswer('');
        if (refiningPath && generated.pathReview) {
          setRefiningPath(false);
          setPathReviewOpen(true);
        } else if (
          !question &&
          (!generated.guidance?.path_proposal || generated.keepOneAgent) &&
          reviewedDraftBrief(openingGoal, generated)
        ) {
          setReview(result.value);
        }
      },
    );
  }
  const refine = () => {
    setReview(null);
    setShowBriefDetails(false);
    setSaved(false);
    setError('');
  };
  const startReview = (nextDetails = details) => {
    if (dictation.isBusy() || guide.isRunning()) return;
    if (!reviewedDraftBrief(goal, nextDetails)) {
      const blocking = blockingField(nextDetails);
      setError(
        blocking === 'goal_selection'
          ? 'Choose one goal to work on before review.'
          : blocking === 'primary_objective'
            ? 'Clarify what you want this agent to help you do.'
            : area.trim()
              ? 'Add a purpose of up to 2,000 characters.'
              : 'Add a knowledge area to give this agent a topic.',
      );
      return;
    }
    const snapshot = save(nextDetails);
    if (snapshot) {
      const { id, revision, opening_goal, notes: savedNotes, details: savedDetails } = snapshot;
      setSaved(false);
      setDetails(nextDetails);
      setReview({
        id,
        revision,
        opening_goal,
        notes: savedNotes,
        ...(savedDetails ? { details: savedDetails } : {}),
      });
    }
  };

  const savePathReview = (plan: PathPlan) => {
    const next = { ...details, pathReview: plan };
    if (!save(next)) return false;
    setDetails(next);
    setPathReviewOpen(true);
    setRefiningPath(false);
    return true;
  };
  const goHome = () => {
    guide.cancel();
    void dictation.cancel();
    router.dismissTo('/');
  };
  const saveAndClose = () => {
    if (save()) goHome();
  };
  if (savedDraftId && !drafts.some((draft) => draft.id === savedDraftId))
    return (
      <>
        <PageHeader title="New agent" back={goHome} />
        <Screen>
          <MissingRecord />
        </Screen>
      </>
    );
  if (pathReviewOpen && details.pathReview)
    return (
      <>
        <PageHeader
          title="Review path"
          back={() => setPathReviewOpen(false)}
          trailing={<TextLink label="Save" onPress={goHome} />}
        />
        <Screen key="path-review" contentStyle={{ gap: 20 }}>
          <PathReview
            plan={details.pathReview}
            notes={Boolean(notes.trim())}
            hasAttachments={files.length > 0}
            error={error}
            onChange={savePathReview}
            refineLabel={localStorage ? 'Refine by talking' : 'Back to goal'}
            onRefine={() => {
              setPathReviewOpen(false);
              setRefiningPath(localStorage);
            }}
            onCreate={() => {
              if (!savedDraftId || savedDraftRevision === undefined) return;
              const result = publishPath(savedDraftId, savedDraftRevision);
              if (result.ok)
                router.replace({
                  pathname: '/paths/[pathId]',
                  params: { pathId: result.value.id },
                });
              else setError(result.error.message);
            }}
          />
        </Screen>
      </>
    );
  const reviewedBrief = review && reviewedDraftBrief(review.opening_goal, review.details);
  if (review && reviewedBrief)
    return (
      <>
        <PageHeader
          title="Review"
          back={refine}
          trailing={<TextLink label="Save" onPress={goHome} />}
        />
        <Screen key="review">
          <BriefReview
            brief={reviewedBrief}
            draftDetails={review.details}
            notes={review.notes}
            error={error}
            saved={saved}
            localStorage={localStorage}
            onRefine={refine}
            onEditBrief={() => {
              refine();
              setShowBriefDetails(true);
            }}
            onSave={goHome}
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
  const candidate = reviewedDraftBrief(goal, details);
  const pathOffer =
    !details.keepOneAgent && !guide.pending && !refiningPath
      ? (details.pathReview ??
        details.guidance?.path_proposal ??
        (!localStorage &&
        /\b(?:understand|learn|explain|study)\b.*\bfourier transforms?\b/i.test(goal)
          ? fourierPath
          : undefined))
      : undefined;
  const writingBrief = showBriefDetails && !details.guidance && !guide.pending;
  const canEditBrief =
    started && !pathOffer && !refiningPath && (details.guidance || !guide.pending);
  const controls = (target: DraftSpeechField, prominent = false) => (
    <DraftDictationControls
      dictation={dictation}
      target={target}
      existingText={Boolean((target === 'goal' ? goal : answer).trim())}
      disabled={guide.pending}
      practiceOpen={practiceOpen}
      onStart={() => speak(target)}
      prominent={prominent}
    />
  );
  const guidePanel = (section: 'question' | 'composer') => (
    <DraftGuidePanel
      section={section}
      details={details}
      endpoint={guide.endpoint}
      pending={guide.pending}
      error={guide.error}
      needsProvider={guide.needsProvider}
      answer={answer}
      answerPrompt={
        pathOffer
          ? 'Or say it differently…'
          : refiningPath
            ? 'Describe what you’d change…'
            : undefined
      }
      onAnswer={editAnswer}
      includeNotes={includeNotes}
      hasNotes={Boolean(notes.trim())}
      onIncludeNotes={setIncludeNotes}
      onConnect={connect}
      onRequest={requestGuide}
      onChoose={chooseGoal}
      onCancel={guide.cancel}
      captureBusy={captureBusy}
      practiceOpen={practiceOpen}
      answerVoice={controls('answer')}
    />
  );
  const manualFields = (
    <Stack>
      <Field
        label="Name"
        value={details.name ?? candidate?.name ?? area}
        onChangeText={(value) => changeDetail('name', value, 'name')}
        maxLength={120}
      />
      <Field
        label="Knowledge area"
        value={area}
        onChangeText={(value) => changeDetail('area', value, 'knowledge_area')}
        maxLength={500}
      />
      <Field
        label="Purpose"
        value={details.objective ?? goal}
        onChangeText={(value) => changeDetail('objective', value, 'primary_objective')}
        multiline
        maxLength={2000}
      />
      <Field
        label="How we'll talk"
        value={approach}
        placeholder={approachByIntention[intention]}
        onChangeText={(value) => changeDetail('approach', value, 'approach')}
        multiline
        maxLength={200}
      />
      <Field
        label="First conversation focus"
        value={details.focus ?? candidate?.first_conversation.focus ?? ''}
        onChangeText={(value) => changeDetail('focus', value, 'first_conversation.focus')}
        multiline
        maxLength={500}
      />
      <IntentionSelector
        value={intention}
        onChange={(value) => changeDetail('intention', value, 'default_intention')}
      />
    </Stack>
  );
  const footer = started ? (
    <SafeAreaView edges={['bottom']} style={{ backgroundColor: colors.canvas }}>
      <View style={{ paddingHorizontal: 20, paddingBottom: 12, gap: 10 }}>
        {refiningPath && details.pathReview && (
          <Button
            label="Review path"
            onPress={() => {
              setRefiningPath(false);
              setPathReviewOpen(true);
            }}
            disabled={captureBusy || guide.pending}
          />
        )}
        {candidate && !pathOffer && !refiningPath && (
          <Button
            label="Review agent"
            disabled={captureBusy || guide.pending}
            onPress={() => startReview()}
          />
        )}
        {localStorage && !writingBrief && guidePanel('composer')}
      </View>
    </SafeAreaView>
  ) : undefined;
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <PageHeader
        title="New agent"
        leading={
          <CircleButton
            icon="close"
            label="Close creation"
            onPress={() => {
              if (dirty.current && goal.trim() && !captureBusy && !guide.pending) saveAndClose();
              else goHome();
            }}
          />
        }
        trailing={goal.trim() ? <TextLink label="Save" onPress={saveAndClose} /> : undefined}
      />
      <Screen key="discovery" contentStyle={{ gap: 24 }} footer={footer}>
        {!started ? (
          <>
            <AppText kind="title" style={{ fontSize: 34, lineHeight: 40, marginTop: 16 }}>
              What do you want to talk about?
            </AppText>
            {(!voiceMode || Boolean(goal.trim())) && (
              <Field
                label="Your goal"
                value={goal}
                onChangeText={editGoal}
                multiline
                maxLength={draftSpeechTextLimit}
                editable={!captureBusy}
                placeholder="I’d like to discuss…"
              />
            )}
            {voiceMode && (
              <View style={{ alignItems: 'center', paddingTop: 12 }}>
                {localStorage ? (
                  controls('goal', true)
                ) : (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="About voice input"
                      onPress={() => {
                        setVoiceMode(false);
                        setError(
                          'Voice input is available in the iPhone app. Type your goal here.',
                        );
                      }}
                      style={[styles.microphone, { backgroundColor: colors.accent }]}
                    >
                      <Symbol name="mic" size={34} color={colors.onAccent} />
                    </Pressable>
                    <AppText style={{ marginTop: 14 }}>Tap to speak</AppText>
                  </>
                )}
              </View>
            )}
            <View style={{ alignItems: 'center' }}>
              <TextLink
                label={voiceMode ? 'Type instead' : 'Speak instead'}
                onPress={() => {
                  void dictation.cancel();
                  setVoiceMode((value) => !value);
                }}
              />
            </View>
            {!goal.trim() && (
              <Stack style={{ gap: 10 }}>
                <AppText kind="caption" muted>
                  Try an example and make it yours
                </AppText>
                {quickGoals.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={item.goal}
                    accessibilityHint={`Edit this ${item.intention} goal`}
                    onPress={() => {
                      editGoal(item.goal);
                      setVoiceMode(false);
                    }}
                    style={{
                      alignSelf: 'flex-start',
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                      borderWidth: 1,
                      paddingVertical: 10,
                      paddingHorizontal: 14,
                      borderRadius: 18,
                    }}
                  >
                    <AppText kind="caption" muted>
                      {item.intention[0]!.toUpperCase() + item.intention.slice(1)}
                    </AppText>
                    <AppText>{item.goal}</AppText>
                  </Pressable>
                ))}
              </Stack>
            )}
            {Boolean(goal.trim()) && (
              <Stack>
                {localStorage && !guide.endpoint && Boolean(guide.error) && (
                  <Notice title="AI connection">{guide.error}</Notice>
                )}
                {localStorage && guide.endpoint && (
                  <AppText kind="caption" muted>
                    Sends your goal to {guide.endpoint.modelId} for a suggested brief. You can edit
                    it before creating your agent.
                  </AppText>
                )}
                <Button
                  label={
                    !localStorage
                      ? 'Continue'
                      : guide.endpoint === undefined
                        ? 'Checking connection…'
                        : guide.endpoint
                          ? 'Draft with AI'
                          : 'Choose AI provider'
                  }
                  disabled={
                    captureBusy || guide.pending || (localStorage && guide.endpoint === undefined)
                  }
                  onPress={() => {
                    if (!localStorage) {
                      if (save()) setStarted(true);
                    } else if (guide.endpoint) requestGuide();
                    else connect();
                  }}
                />
                {localStorage && (
                  <TextLink
                    label="Write the brief myself"
                    onPress={() => {
                      if (!save()) return;
                      setStarted(true);
                      setShowBriefDetails(true);
                    }}
                  />
                )}
              </Stack>
            )}
          </>
        ) : (
          <>
            <View
              style={{
                alignSelf: 'flex-end',
                maxWidth: '90%',
                backgroundColor: colors.inset,
                borderRadius: 20,
                borderBottomRightRadius: 6,
                padding: 16,
              }}
            >
              <AppText>{goal}</AppText>
            </View>
            {thread.length > 1 && (
              <View style={{ gap: 18 }}>
                {thread
                  .filter(
                    (message, index) =>
                      message.kind !== 'goal' &&
                      !(index === thread.length - 1 && message.kind === 'question'),
                  )
                  .map((message, index) => (
                    <AppText
                      key={index}
                      muted={message.kind === 'question'}
                      style={
                        message.kind !== 'question'
                          ? {
                              alignSelf: 'flex-end',
                              backgroundColor: colors.inset,
                              padding: 14,
                              borderRadius: 16,
                              maxWidth: '90%',
                            }
                          : undefined
                      }
                    >
                      {message.text}
                    </AppText>
                  ))}
              </View>
            )}
            {pathOffer ? (
              <>
                <PathOffer
                  plan={pathOffer}
                  disabled={captureBusy || guide.pending}
                  onAccept={() => savePathReview(pathOffer)}
                  onDecline={() => {
                    const next: DraftDetails = {
                      ...details,
                      area: details.area || pathOffer.name,
                      keepOneAgent: true,
                    };
                    delete next.pathReview;
                    startReview(next);
                  }}
                />
                {localStorage && !guide.endpoint && guidePanel('question')}
              </>
            ) : refiningPath && details.pathReview && !guide.pending ? (
              <>
                <AppText kind="heading">
                  What would you change about {details.pathReview.name}?
                </AppText>
                {(guide.error || !guide.endpoint) && guidePanel('question')}
              </>
            ) : writingBrief ? (
              <AppText muted>
                {area.trim()
                  ? 'Adjust any detail, then review your agent.'
                  : 'Add a knowledge area to review your agent. You can change the other details too.'}
              </AppText>
            ) : localStorage ? (
              guidePanel('question')
            ) : (
              <>
                <AppText kind="heading">Shape a partner around your goal.</AppText>
                <AppText muted>
                  AI-guided clarification is available in the iPhone app. You can edit and review a
                  sample brief here.
                </AppText>
              </>
            )}
            {!guide.pending && (
              <TextLink
                label="Edit your original goal"
                onPress={() => {
                  setStarted(false);
                  setVoiceMode(false);
                }}
              />
            )}
          </>
        )}
        {Boolean(goal.trim()) && (
          <Group>
            {canEditBrief && (
              <>
                <ListRow
                  label="Edit brief details"
                  icon="pencil-outline"
                  expanded={showBriefDetails}
                  onPress={() => setShowBriefDetails((value) => !value)}
                />
                {showBriefDetails && (
                  <View
                    style={[
                      styles.actionContent,
                      { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
                    ]}
                  >
                    {manualFields}
                  </View>
                )}
              </>
            )}
            <ListRow
              label={notes || files.length ? 'Edit notes' : 'Add notes'}
              icon="document-text-outline"
              expanded={showNotes}
              onPress={() => {
                void dictation.cancel();
                setShowNotes((value) => !value);
              }}
              last={!showNotes}
            />
            {showNotes && (
              <Stack style={styles.actionContent}>
                <Field
                  label="Notes"
                  value={notes}
                  onChangeText={(value) => update(() => setNotes(value))}
                  multiline
                  maxLength={20000}
                />
                <ConversationAttachments
                  files={files}
                  onChange={(next) => update(() => setFiles(next))}
                  picking={pickingFile}
                  onPicking={setPickingFile}
                  disabled={dictation.state.phase !== 'idle' || guide.pending}
                  preview={!localStorage}
                  saved
                />
                {localStorage && files.length > 0 && (
                  <ToggleRow
                    label="Use attachments to draft"
                    value={includeAttachments}
                    onChange={setIncludeAttachments}
                    disabled={captureBusy || guide.pending}
                    detail="Sends reviewed text excerpts to your AI provider while drafting."
                  />
                )}
              </Stack>
            )}
          </Group>
        )}
        {localStorage && !started && (
          <ToggleRow
            label="Save setup transcript"
            value={saveTranscript}
            onChange={setSaveTranscript}
            disabled={Boolean(savedDraftId) || captureStarted || captureBusy || guide.pending}
            detail="Keep submitted setup text on this phone until the agent is created or the draft is removed."
          />
        )}
        {Boolean(error) && <Notice title="Check your draft">{error}</Notice>}
      </Screen>
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  actionContent: { paddingHorizontal: 16, paddingVertical: 12 },
  microphone: {
    width: 84,
    height: 84,
    borderRadius: 42,
    justifyContent: 'center',
    alignItems: 'center',
    boxShadow: '0 0 0 10px rgba(37,93,75,.1)',
  },
});
