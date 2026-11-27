import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import type { ComponentProps } from 'react';
import { usePreview } from '@/preview/store';
import { useDraftDictation } from './use-draft-dictation';
import { DraftDictationControls } from './draft-dictation-controls';
import type { Agent, AgentBrief, Intention, Result } from '@/domain/contracts';
import { agentBriefSchema } from '@/domain/contracts';
import type { AgentEditDraft, EditDraftVersion } from '@/domain/agent-edit';
import { changesPurpose, describeBriefChanges } from '@/preview/edits';
import type { BriefEditMode } from '@/preview/model';
import { generateAgentRevision } from '@/services/drafting/agent-revision';
import { ChoiceGroup, Disclosure, EditorSheet } from '@/ui/controls';
import { AppText, Button, Field as BaseField, Notice, Stack } from '@/ui/primitives';
import { useTheme } from '@/ui/theme';
import { useDraftRequest } from './use-draft-guide';

function Field(props: ComponentProps<typeof BaseField>) {
  return (
    <BaseField
      {...props}
      style={[
        {
          backgroundColor: 'transparent',
          borderWidth: 0,
          borderRadius: 0,
          borderBottomWidth: StyleSheet.hairlineWidth,
          paddingHorizontal: 0,
        },
        props.style,
      ]}
    />
  );
}

type SavedEditor = {
  draft?: AgentEditDraft;
  save: (
    brief: AgentBrief,
    expected: EditDraftVersion | null,
    modelId?: string,
  ) => Result<AgentEditDraft>;
  discard: (expected: EditDraftVersion) => Result<void>;
  practiceOpen: boolean;
  canSuggest: () => boolean;
};

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
const intentions: { value: Intention; label: string }[] = [
  { value: 'build', label: 'Build' },
  { value: 'refresh', label: 'Refresh' },
  { value: 'prepare', label: 'Prepare' },
];
const emptyScenario = {
  situation: '',
  audience: null,
  ai_role: null,
  position: null,
  event_date: null,
};

export function AgentBriefEditor({
  agent,
  onClose,
  onApply,
  durable,
}: {
  agent: Agent;
  onClose: () => void;
  onApply: (brief: AgentBrief, mode: BriefEditMode, draft: AgentEditDraft | null) => Result<Agent>;
  durable?: SavedEditor;
}) {
  const { getSnapshot } = usePreview();
  const dictation = useDraftDictation(Boolean(durable), getSnapshot);
  const initial = durable?.draft?.brief ?? agent.brief;
  const [saved, setSaved] = useState(durable?.draft ?? null);
  const [brief, setBrief] = useState(initial);
  const [approach, setApproach] = useState(initial.approach.preferences.join('\n'));
  const [include, setInclude] = useState(initial.scope.include.join('\n'));
  const [exclude, setExclude] = useState(initial.scope.exclude.join('\n'));
  const [request, setRequest] = useState('');
  const [review, setReview] = useState(false);
  const [mode, setMode] = useState<'new_agent' | 'repurpose'>('new_agent');
  const [error, setError] = useState('');
  const guide = useDraftRequest(Boolean(durable));
  const { colors } = useTheme();
  const candidate = {
    ...brief,
    scope: { include: lines(include), exclude: lines(exclude) },
    approach: { preferences: lines(approach) },
  };
  const changes = describeBriefChanges(agent.brief, candidate);
  const material = changesPurpose(agent.brief, candidate);
  const stale = Boolean(saved && saved.baseRevision !== agent.revision);

  function close() {
    guide.cancel();
    void dictation.cancel();
    onClose();
  }

  function validate() {
    const parsed = agentBriefSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the required fields.');
      return null;
    }
    return parsed.data;
  }

  function accept(value: AgentBrief) {
    setBrief(value);
    setApproach(value.approach.preferences.join('\n'));
    setInclude(value.scope.include.join('\n'));
    setExclude(value.scope.exclude.join('\n'));
  }

  function save(value: AgentBrief, expected: AgentEditDraft | null, modelId?: string) {
    if (!durable) return { ok: true, value: null } as const;
    const result = durable.save(value, expected, modelId);
    if (result.ok) setSaved(result.value);
    else setError(result.error.message);
    return result;
  }

  function submit() {
    if (guide.isRunning() || dictation.isBusy() || stale) return;
    const valid = validate();
    if (!valid) return;
    if (review) {
      const result = onApply(valid, material ? mode : 'update', saved);
      if (!result.ok) setError(result.error.message);
      return;
    }
    if (!describeBriefChanges(agent.brief, valid).length) {
      setError('There are no changes to apply.');
      return;
    }
    if (!save(valid, saved).ok) return;
    accept(valid);
    setMode('new_agent');
    setError('');
    setReview(true);
  }

  function suggest() {
    if (!durable?.canSuggest() || guide.isRunning() || dictation.isBusy() || !request.trim())
      return;
    const valid = validate();
    if (!valid) return;
    let expected = saved;
    if (describeBriefChanges(agent.brief, valid).length) {
      const result = save(valid, expected);
      if (!result.ok) return;
      expected = result.value;
    }
    setError('');
    void guide.run(
      { kind: 'edit', agent, draft: expected },
      (provider, signal) =>
        generateAgentRevision(
          provider,
          valid,
          request,
          expected?.revision ?? agent.revision,
          signal,
        ),
      (proposal, modelId) => {
        if (!describeBriefChanges(valid, proposal).length) {
          setError('The model suggested no changes.');
          return;
        }
        if (!save(proposal, expected, modelId).ok) return;
        accept(proposal);
        setRequest('');
        setMode('new_agent');
        setReview(true);
      },
    );
  }

  function discard() {
    if (!saved || !durable) return;
    Alert.alert('Discard this edit draft?', 'The accepted agent brief will stay in use.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Discard draft',
        style: 'destructive',
        onPress: () => {
          const result = durable.discard(saved);
          if (result.ok) close();
          else setError(result.error.message);
        },
      },
    ]);
  }
  if (saved && !durable?.draft) {
    return (
      <EditorSheet title="Edit draft unavailable" onClose={close} footer={null}>
        <Notice title="This edit draft is no longer available">
          It may have expired or been removed. Close this editor to start a new edit.
        </Notice>
      </EditorSheet>
    );
  }
  return (
    <EditorSheet
      title={review ? 'Review changes' : 'Edit brief'}
      onClose={close}
      footer={
        <>
          {Boolean(error) && (
            <AppText accessibilityRole="alert" style={{ color: colors.error }}>
              {error}
            </AppText>
          )}
          {!stale && (
            <Button
              label={
                review
                  ? material && mode === 'new_agent'
                    ? durable
                      ? 'Create new agent'
                      : 'Create new preview agent'
                    : 'Apply changes'
                  : 'Review changes'
              }
              disabled={
                changes.length === 0 || guide.pending || Boolean(review && durable?.practiceOpen)
              }
              onPress={submit}
            />
          )}
          {!review && !stale && durable && (
            <Button
              label="Save draft and close"
              variant="secondary"
              disabled={!changes.length || guide.pending}
              onPress={() => {
                const valid = validate();
                if (valid && save(valid, saved).ok) close();
              }}
            />
          )}
          {saved && !review && !guide.pending && durable && (
            <Button label="Discard saved draft" variant="secondary" onPress={discard} />
          )}
          <Button
            label={review ? 'Keep editing' : durable ? 'Close' : 'Cancel'}
            variant="secondary"
            onPress={
              review
                ? () => {
                    setReview(false);
                    setError('');
                  }
                : close
            }
          />
        </>
      }
    >
      {stale ? (
        <Notice title="The accepted brief has changed">
          Discard this outdated proposal and start from the current accepted brief.
        </Notice>
      ) : review ? (
        <>
          {durable?.practiceOpen && (
            <Notice title="Conversation still open">End it before applying this revision.</Notice>
          )}
          {material ? (
            <Stack>
              <Notice title="This changes the agent's purpose">
                A new agent gets its own history. Repurposing keeps earlier history and notes and
                starts fresh memory.
              </Notice>
              <ChoiceGroup
                label="Apply purpose change"
                value={mode}
                onChange={setMode}
                options={[
                  {
                    value: 'new_agent',
                    label: 'Create a new agent',
                    description: 'Keep the original partner and give this purpose a fresh start.',
                  },
                  {
                    value: 'repurpose',
                    label: 'Repurpose this agent',
                    description:
                      'Keep earlier history, reset continuity, and review existing notes.',
                  },
                ]}
              />
            </Stack>
          ) : (
            <AppText muted>Same purpose, so memory and history carry over.</AppText>
          )}
          {changes.map((change) => (
            <View
              key={change.label}
              style={{
                paddingVertical: 18,
                gap: 8,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderColor: colors.border,
              }}
            >
              <AppText kind="caption" muted>
                {change.label}
              </AppText>
              <AppText kind="caption" muted>
                Before
              </AppText>
              <AppText muted>{change.before || 'Not specified'}</AppText>
              <AppText kind="caption" muted>
                After
              </AppText>
              <AppText kind="subheading">{change.after || 'Not specified'}</AppText>
            </View>
          ))}
        </>
      ) : guide.pending ? (
        <>
          <Notice title="Drafting a proposal">The accepted brief is still in use.</Notice>
          <Button label="Cancel AI request" variant="secondary" onPress={guide.cancel} />
        </>
      ) : (
        <>
          <Field
            label="Agent name"
            value={brief.name}
            onChangeText={(name) => setBrief({ ...brief, name })}
            maxLength={120}
          />
          <Field
            label="Knowledge area"
            value={brief.knowledge_area}
            onChangeText={(knowledge_area) => setBrief({ ...brief, knowledge_area })}
            maxLength={500}
          />
          <Field
            label="Purpose"
            value={brief.primary_objective}
            onChangeText={(primary_objective) => setBrief({ ...brief, primary_objective })}
            multiline
            maxLength={2000}
          />
          <Field
            label="Conversation approach"
            value={approach}
            onChangeText={setApproach}
            multiline
            maxLength={1205}
            hint="One preference per line, up to six. Explain unfamiliar ideas, then return to conversation."
          />
          <Disclosure title="First conversation">
            <Field
              label="First conversation focus"
              value={brief.first_conversation.focus}
              onChangeText={(focus) =>
                setBrief({ ...brief, first_conversation: { ...brief.first_conversation, focus } })
              }
              multiline
              maxLength={500}
            />
            <Field
              label="Example opening"
              value={brief.first_conversation.opening_question}
              onChangeText={(opening_question) =>
                setBrief({
                  ...brief,
                  first_conversation: { ...brief.first_conversation, opening_question },
                })
              }
              multiline
              maxLength={500}
            />
          </Disclosure>
          {durable && (
            <>
              <Disclosure title="Scope and default intention">
                <Field
                  label="Starting point"
                  value={brief.starting_point ?? ''}
                  multiline
                  maxLength={1000}
                  onChangeText={(value) => setBrief({ ...brief, starting_point: value || null })}
                />
                <Field
                  label="Topics to include"
                  value={include}
                  onChangeText={setInclude}
                  hint="One topic per line, up to eight."
                  multiline
                  maxLength={1607}
                />
                <Field
                  label="Topics to leave out"
                  value={exclude}
                  onChangeText={setExclude}
                  hint="One topic per line, up to six."
                  multiline
                  maxLength={1205}
                />
                <ChoiceGroup
                  label="Default intention"
                  options={intentions}
                  value={brief.default_intention}
                  onChange={(default_intention) => setBrief({ ...brief, default_intention })}
                />
              </Disclosure>
              <Disclosure title="Preparation scenario">
                {brief.scenario ? (
                  <>
                    {(
                      [
                        ['situation', 'Situation', 1000],
                        ['audience', 'Audience', 500],
                        ['ai_role', 'Partner role', 500],
                        ['position', 'Position', 500],
                        ['event_date', 'Event date (YYYY-MM-DD)', 10],
                      ] as const
                    ).map(([key, label, maxLength]) => (
                      <Field
                        key={key}
                        label={label}
                        value={brief.scenario?.[key] ?? ''}
                        maxLength={maxLength}
                        onChangeText={(value) =>
                          setBrief({
                            ...brief,
                            scenario: {
                              ...(brief.scenario ?? emptyScenario),
                              [key]: key === 'situation' ? value : value || null,
                            },
                          })
                        }
                      />
                    ))}
                    <Button
                      label="Remove scenario"
                      variant="secondary"
                      onPress={() => setBrief({ ...brief, scenario: null })}
                    />
                  </>
                ) : (
                  <Button
                    label="Add scenario"
                    variant="secondary"
                    onPress={() => setBrief({ ...brief, scenario: emptyScenario })}
                  />
                )}
              </Disclosure>
              <Disclosure title="Or say what to change…">
                <Field
                  label="What should change?"
                  value={request}
                  onChangeText={setRequest}
                  multiline
                  maxLength={2000}
                />
                <DraftDictationControls
                  dictation={dictation}
                  target="answer"
                  existingText={Boolean(request.trim())}
                  disabled={guide.pending}
                  practiceOpen={durable.practiceOpen}
                  onStart={() => void dictation.start('answer', setRequest)}
                />
                <AppText muted>
                  Repartee sends the brief and your edit request to the saved AI endpoint. The
                  proposal is saved for review.
                </AppText>
                {guide.endpoint && (
                  <AppText kind="caption" muted>
                    {guide.endpoint.modelId} · {guide.endpoint.destination}
                  </AppText>
                )}
                {guide.endpoint === null && (
                  <AppText muted>
                    Review your AI connection in Settings to request a proposal.
                  </AppText>
                )}
                {durable.practiceOpen && (
                  <AppText muted>End the current conversation to request a proposal.</AppText>
                )}
                {Boolean(guide.error) && <AppText accessibilityRole="alert">{guide.error}</AppText>}
                <Button
                  label="Suggest changes"
                  variant="secondary"
                  disabled={!guide.endpoint || !request.trim() || durable.practiceOpen}
                  onPress={suggest}
                />
              </Disclosure>
            </>
          )}
        </>
      )}
    </EditorSheet>
  );
}
export function NotesEditor({
  initialValue,
  onClose,
  onSave,
  localStorage = false,
}: {
  initialValue: string;
  onClose: () => void;
  onSave: (notes: string) => Result<void>;
  localStorage?: boolean;
}) {
  const [notes, setNotes] = useState(initialValue);
  const [error, setError] = useState('');
  return (
    <EditorSheet
      title="Notes"

      onClose={onClose}
      footer={
        <>
          <Button
            label="Save notes"
            onPress={() => {
              const result = onSave(notes);
              if (result.ok) onClose();
              else setError(result.error.message);
            }}
          />
          <Button label="Cancel" variant="secondary" onPress={onClose} />
        </>
      }
    >
      <Field
        label="Notes"
        value={notes}
        onChangeText={setNotes}
        multiline
        maxLength={20_000}
        hideLabel
        style={{ minHeight: 340, borderWidth: 0, fontSize: 16, lineHeight: 26 }}
        hint={
          localStorage
            ? 'Shared with your AI provider when included in a conversation.'
            : 'Notes stay in this running preview.'
        }
        {...(error ? { error } : {})}
      />
    </EditorSheet>
  );
}
