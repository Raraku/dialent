import type { Agent } from '@/domain/contracts';
import { AgentBriefCard } from '@/features/agents/components';
import { AgentBriefEditor } from '@/features/agents/brief-editor';
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { usePreview } from '@/preview/store';
import {
  AppText,
  Button,
  Chip,
  Field,
  Notice,
  PreviewNotice,
  Screen,
  Stack,
} from '@/ui/primitives';

export default function CreateScreen() {
  const { draftId } = useLocalSearchParams<{ draftId?: string }>();
  const { drafts, saveGoal, agents, applyBriefEdit } = usePreview();
  const [goal, setGoal] = useState(
    drafts.find((draft) => draft.id === draftId)?.opening_goal ?? '',
  );
  const [notes, setNotes] = useState(drafts.find((draft) => draft.id === draftId)?.notes ?? '');
  const [savedDraftId, setSavedDraftId] = useState(draftId);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Agent | null>(null);
  const [exampleId, setExampleId] = useState(agents[0]?.id);
  const [showNotes, setShowNotes] = useState(false);
  const [review, setReview] = useState(false);
  const [saved, setSaved] = useState(false);
  const example = agents.find((agent) => agent.id === exampleId);
  if (review && example) {
    return (
      <>
        <Screen>
          <PreviewNotice />
          <Chip label="Example brief · Not generated from your input" />
          <AppText kind="title">{example.brief.name}</AppText>
          <AgentBriefCard brief={example.brief} onEdit={() => setEditing(example)} />
          <Button
            label="View example agent"
            onPress={() =>
              router.push({ pathname: '/agents/[agentId]', params: { agentId: example.id } })
            }
          />
          <Button label="Back to your goal" variant="secondary" onPress={() => setReview(false)} />
        </Screen>
        {editing && (
          <AgentBriefEditor
            agent={editing}
            onClose={() => setEditing(null)}
            onApply={(brief, mode) => {
              const result = applyBriefEdit(editing.id, editing.revision, brief, mode);
              if (result.ok) {
                setExampleId(result.value.id);
                setEditing(null);
              }
              return result;
            }}
          />
        )}
      </>
    );
  }
  return (
    <Screen>
      <PreviewNotice />
      <Stack>
        <AppText kind="eyebrow" muted>
          Start with an intention
        </AppText>
        <AppText kind="title">What would you like{`\n`}to talk about?</AppText>
        <AppText muted>Something to understand, keep fresh, or prepare to explain.</AppText>
      </Stack>
      <Field
        label="Your goal"
        placeholder="I'd like to explain database tradeoffs to my team…"
        value={goal}
        onChangeText={(value) => {
          setGoal(value);
          setSaved(false);
        }}
        multiline
        maxLength={4000}
      />
      <Button
        label={showNotes ? 'Hide notes' : 'Add notes (optional)'}
        variant="secondary"
        onPress={() => setShowNotes((current) => !current)}
      />
      {showNotes && (
        <Field
          label="Reference notes"
          value={notes}
          onChangeText={(value) => {
            setNotes(value);
            setSaved(false);
          }}
          multiline
          maxLength={20_000}
          hint="Notes stay with this draft during the running preview; they reset on reload."
        />
      )}
      <Notice title="Full transcript saving is off">
        Agent briefs and recaps will provide continuity. Voice and AI refinement are part of the
        upcoming implementation.
      </Notice>
      <Button
        label="Save preview draft"
        disabled={!goal.trim()}
        onPress={() => {
          const result = saveGoal(goal, notes, savedDraftId);
          if (result.ok) {
            setSavedDraftId(result.value.id);
            setSaved(true);
            setError('');
          } else setError(result.error.message);
        }}
      />
      {Boolean(error) && <Notice title="Could not save this preview draft">{error}</Notice>}
      {saved && (
        <Notice title="Added to preview drafts">
          Your goal is available on Agents until the app reloads.
        </Notice>
      )}
      <Button label="View an example brief" variant="secondary" onPress={() => setReview(true)} />
      <Button label="Return to agents" variant="secondary" onPress={() => router.navigate('/')} />
    </Screen>
  );
}
