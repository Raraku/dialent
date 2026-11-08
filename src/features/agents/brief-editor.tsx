import { useState } from 'react';
import type { Agent, AgentBrief, Result } from '@/domain/contracts';
import { agentBriefSchema } from '@/domain/contracts';
import { changesPurpose, describeBriefChanges } from '@/preview/edits';
import type { BriefEditMode } from '@/preview/model';
import { ChoiceGroup, Disclosure, EditorSheet } from '@/ui/controls';
import { AppText, Button, Card, Field, Notice, Stack } from '@/ui/primitives';
import { useTheme } from '@/ui/theme';

export function AgentBriefEditor({
  agent,
  onClose,
  onApply,
}: {
  agent: Agent;
  onClose: () => void;
  onApply: (brief: AgentBrief, mode: BriefEditMode) => Result<Agent>;
}) {
  const [brief, setBrief] = useState(agent.brief);
  const [approach, setApproach] = useState(agent.brief.approach.preferences.join('\n'));
  const [review, setReview] = useState(false);
  const [mode, setMode] = useState<'new_agent' | 'repurpose'>('new_agent');
  const [error, setError] = useState('');
  const { colors } = useTheme();
  const candidate = {
    ...brief,
    approach: {
      preferences: approach
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    },
  };
  const changes = describeBriefChanges(agent.brief, candidate);
  const material = changesPurpose(agent.brief, candidate);
  function submit() {
    const parsed = agentBriefSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the required fields.');
      return;
    }
    if (!review) {
      if (describeBriefChanges(agent.brief, parsed.data).length === 0) {
        setError('There are no changes to apply.');
        return;
      }
      setBrief(parsed.data);
      setApproach(parsed.data.approach.preferences.join('\n'));
      setError('');
      setReview(true);
      return;
    }
    const result = onApply(parsed.data, material ? mode : 'update');
    if (!result.ok) setError(result.error.message);
  }
  return (
    <EditorSheet
      title={review ? 'Review agent changes' : 'Edit agent brief'}
      subtitle="Changes apply to this preview and reset on reload."
      onClose={onClose}
      footer={
        <>
          {Boolean(error) && (
            <AppText accessibilityRole="alert" style={{ color: colors.error }}>
              {error}
            </AppText>
          )}
          <Button
            label={
              review
                ? material && mode === 'new_agent'
                  ? 'Create new preview agent'
                  : 'Apply changes'
                : 'Review changes'
            }
            disabled={changes.length === 0}
            onPress={submit}
          />
          <Button
            label={review ? 'Keep editing' : 'Cancel'}
            variant="secondary"
            onPress={
              review
                ? () => {
                    setReview(false);
                    setError('');
                  }
                : onClose
            }
          />
        </>
      }
    >
      {review ? (
        <>
          {changes.map((change) => (
            <Card key={change.label}>
              <AppText kind="heading">{change.label}</AppText>
              <AppText kind="caption" muted>
                Before
              </AppText>
              <AppText muted>{change.before || 'Not specified'}</AppText>
              <AppText kind="caption" muted>
                After
              </AppText>
              <AppText>{change.after || 'Not specified'}</AppText>
            </Card>
          ))}
          {material ? (
            <Stack>
              <Notice title="This changes the agent's purpose">
                A new agent gets its own history. Repurposing keeps earlier history and starts fresh
                memory; existing notes remain attached.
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
            <Notice title="Keep your continuity">
              These changes preserve the agent&apos;s knowledge area and purpose.
            </Notice>
          )}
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
        </>
      )}
    </EditorSheet>
  );
}
export function NotesEditor({
  initialValue,
  onClose,
  onSave,
}: {
  initialValue: string;
  onClose: () => void;
  onSave: (notes: string) => Result<void>;
}) {
  const [notes, setNotes] = useState(initialValue);
  const [error, setError] = useState('');
  return (
    <EditorSheet
      title="Reference notes"
      subtitle="Optional context for this agent. Changes stay in this running preview."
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
        hint={`${notes.length.toLocaleString()} / 20,000 characters. Notes provide context; they don't override the agent's purpose.`}
        {...(error ? { error } : {})}
      />
    </EditorSheet>
  );
}
