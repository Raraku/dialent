import { useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { Agent, ContextNoteId, MemoryPreferenceId } from '@/domain/contracts';
import { agentContextNotes, agentMemory, agentPreferences, nextFocus } from '@/domain/continuity';
import { AgentBriefCard } from '@/features/agents/components';
import { AgentBriefEditor, NotesEditor } from '@/features/agents/brief-editor';
import { practiceIsOpen } from '@/features/agents/use-draft-dictation';
import { SessionList } from '@/features/conversations/session-list';
import { releasePracticeRuntime } from '@/features/conversations/practice-runtime';
import { finishLocalRemoval } from '@/features/conversations/local-removal';
import { usePreview } from '@/preview/store';
import { Disclosure, SectionHeader } from '@/ui/controls';
import { Action } from '@/ui/editorial';
import {
  AppText,
  Button,
  Card,
  Chip,
  ErrorState,
  PreviewNotice,
  Screen,
  Stack,
} from '@/ui/primitives';

export default function AgentDetailScreen() {
  const { agentId } = useLocalSearchParams<{ agentId: string }>();
  const store = usePreview();
  const {
    agents,
    sessions,
    activeSession,
    applyBriefEdit,
    agentEdits,
    saveAgentEdit,
    publishAgentEdit,
    discardAgentEdit,
    saveNotes,
    briefConfiguration,
    resetMemory,
    revisitSchedules,
    setAgentArchived,
    deleteAgent,
    localStorage,
  } = store;
  const [editing, setEditing] = useState<Agent | null>(null);
  const [editingNotes, setEditingNotes] = useState<Agent | null>(null);
  const [memoryError, setMemoryError] = useState('');
  const [archiveError, setArchiveError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const agent = agents.find((item) => item.id === agentId);
  if (!agent)
    return (
      <Screen>
        <ErrorState
          title="Agent not found"
          detail="This agent isn't available in the current preview."
          onRetry={() => router.replace('/')}
        />
      </Screen>
    );
  const suggestion = nextFocus(agent, sessions);
  const editDraft = agentEdits[agent.id];
  const practiceOpen = practiceIsOpen(store);
  const previous = sessions.filter((session) => session.agent_id === agent.id);
  const memory = localStorage ? agentMemory(agent, previous) : [];
  const preferences = localStorage ? agentPreferences(agent, previous) : [];
  const contextNotes = localStorage ? agentContextNotes(agent, previous) : [];
  const activeHere =
    activeSession?.agent_id === agent.id &&
    (activeSession.status === 'active' || activeSession.status === 'paused');

  function confirmReset(current: Agent) {
    Alert.alert(
      'Reset conversation memory?',
      'Past conversations and recaps stay in history. Future conversations start fresh.' +
        (activeHere ? ' The current conversation will end.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset memory',
          style: 'destructive',
          onPress: () => {
            const result = resetMemory(current.id, current.memory_epoch);
            setMemoryError(result.ok ? '' : result.error.message);
            if (result.ok && result.value) releasePracticeRuntime(result.value);
          },
        },
      ],
    );
  }
  function confirmPreferenceRemoval(current: Agent, id: MemoryPreferenceId) {
    const active = store.getSnapshot().activeSession;
    const endsPractice =
      (active?.status === 'active' || active?.status === 'paused') &&
      active.memory_preference_ids?.includes(id);
    Alert.alert(
      'Remove this preference?',
      'Future conversations will stop using it.' +
        (endsPractice ? ' The current conversation will end.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove preference',
          style: 'destructive',
          onPress: () => {
            const result = store.removePreference(current.id, id);
            setMemoryError(result.ok ? '' : result.error.message);
            if (result.ok && result.value) void releasePracticeRuntime(result.value);
          },
        },
      ],
    );
  }
  function confirmContextRemoval(current: Agent, id: ContextNoteId) {
    const active = store.getSnapshot().activeSession;
    const endsPractice =
      (active?.status === 'active' || active?.status === 'paused') &&
      active.context_note_ids?.includes(id);
    Alert.alert(
      'Remove this context note?',
      'Future conversations will stop using it.' +
        (endsPractice ? ' The current conversation will end.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove note',
          style: 'destructive',
          onPress: () => {
            const result = store.removeContextNote(current.id, id);
            setMemoryError(result.ok ? '' : result.error.message);
            if (result.ok && result.value) void releasePracticeRuntime(result.value);
          },
        },
      ],
    );
  }
  function changeArchive(current: Agent) {
    const apply = () => {
      const result = setAgentArchived(current.id, !current.archived);
      setArchiveError(result.ok ? '' : result.error.message);
    };
    if (current.archived) apply();
    else
      Alert.alert(
        'Archive this agent?',
        'Its brief and conversations stay available in history. Its revisit schedule turns off.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Archive', onPress: apply },
        ],
      );
  }
  function confirmDelete(current: Agent) {
    Alert.alert(
      'Delete this agent?',
      'This removes its brief, notes, conversation history, memory, and revisit schedule from this iPhone.' +
        (activeHere ? ' The current conversation will end.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete agent',
          style: 'destructive',
          onPress: () => {
            const result = deleteAgent(current.id);
            if (!result.ok) {
              setDeleteError(result.error.message);
              return;
            }
            finishLocalRemoval(store, result.value);
            router.dismissTo('/');
          },
        },
      ],
    );
  }
  return (
    <>
      <Screen>
        {!localStorage && <PreviewNotice />}
        <Stack>
          <Chip label={agent.brief.knowledge_area} />
          <AppText kind="title">{agent.brief.name}</AppText>
          <AppText>{agent.brief.primary_objective}</AppText>
        </Stack>
        {agent.archived ? (
          <Card>
            <AppText kind="heading">Archived</AppText>
            <Button label="Restore agent" onPress={() => changeArchive(agent)} />
          </Card>
        ) : (
          <Card>
            <AppText kind="eyebrow" muted>
              {suggestion.label}
            </AppText>
            <AppText kind="heading">{suggestion.focus}</AppText>
            <Button
              label="Start a conversation"
              onPress={() =>
                router.push({ pathname: '/agents/[agentId]/setup', params: { agentId: agent.id } })
              }
            />
          </Card>
        )}
        {localStorage && !agent.archived && (
          <Card>
            <SectionHeader
              title="Revisit schedule"
              action={{
                label: revisitSchedules[agent.id]?.enabled ? 'Manage schedule' : 'Set schedule',
                onPress: () =>
                  router.push({
                    pathname: '/agents/[agentId]/reminder',
                    params: { agentId: agent.id },
                  }),
              }}
            />
            <AppText muted>
              {revisitSchedules[agent.id]?.enabled
                ? `Every ${revisitSchedules[agent.id]?.cadenceDays} calendar days`
                : 'Choose when to revisit this agent.'}
            </AppText>
          </Card>
        )}
        <AgentBriefCard
          brief={agent.brief}
          {...(localStorage
            ? { readConfiguration: () => briefConfiguration(agent.id, agent.revision) }
            : {})}
          editLabel={editDraft ? 'Resume edit draft' : 'Edit brief'}
          {...(!agent.archived ? { onEdit: () => setEditing(agent) } : {})}
        />
        <Card>
          <SectionHeader
            title="Reference notes"
            action={{
              label: agent.notes ? 'Edit notes' : 'Add notes',
              onPress: () => setEditingNotes(agent),
            }}
          />
          {agent.notes ? (
            <Disclosure title="Read notes">
              <AppText>{agent.notes}</AppText>
            </Disclosure>
          ) : (
            <AppText muted>
              Add definitions, examples, or an argument you want to explore. Your notes are optional
              context.
            </AppText>
          )}
        </Card>
        {localStorage && (
          <Card>
            <SectionHeader
              title="Conversation memory"
              action={{ label: 'Reset memory', onPress: () => confirmReset(agent) }}
            />
            <AppText muted>
              {memory.length
                ? 'Future conversations can draw on these recent saved recaps.'
                : 'New saved recaps can supply concepts and questions for future conversations.'}
            </AppText>
            {memory.length > 0 && (
              <Disclosure title="Review remembered topics and questions">
                {memory.map(({ source, coverage, concepts, questions }) => (
                  <Stack key={source.session_id}>
                    {coverage === 'partial' && <Chip label="Partial recap" />}
                    {concepts.length > 0 && <AppText kind="label">Discussed concepts</AppText>}
                    {concepts.map((concept, index) => (
                      <AppText key={index}>{concept}</AppText>
                    ))}
                    {questions.length > 0 && <AppText kind="label">Questions to revisit</AppText>}
                    {questions.map((question, index) => (
                      <AppText key={index} muted>
                        {question}
                      </AppText>
                    ))}
                    <Button
                      label="Open source recap"
                      variant="secondary"
                      onPress={() =>
                        router.push({
                          pathname: '/sessions/[sessionId]/recap',
                          params: { sessionId: source.session_id },
                        })
                      }
                    />
                  </Stack>
                ))}
              </Disclosure>
            )}
            <Disclosure title="Saved context">
              {!agent.archived && (
                <AppText muted>
                  Say “Remember that…” during a conversation to save a note for next time.
                </AppText>
              )}
              {contextNotes.map(({ id, source, text }) => (
                <Stack key={id}>
                  <AppText>{text}</AppText>
                  <Button
                    label="Open source conversation"
                    variant="secondary"
                    onPress={() =>
                      router.push({
                        pathname: '/sessions/[sessionId]/recap',
                        params: { sessionId: source },
                      })
                    }
                  />
                  <Button
                    label="Remove context note"
                    variant="secondary"
                    onPress={() => confirmContextRemoval(agent, id)}
                  />
                </Stack>
              ))}
            </Disclosure>
            <Disclosure title="Future conversation preferences">
              {preferences.length ? (
                preferences.map(({ id, source, text }) => (
                  <Stack key={id}>
                    <AppText>{text}</AppText>
                    <Button
                      label="Open source conversation"
                      variant="secondary"
                      onPress={() =>
                        router.push({
                          pathname: '/sessions/[sessionId]/recap',
                          params: { sessionId: source },
                        })
                      }
                    />
                    <Button
                      label="Remove preference"
                      variant="secondary"
                      onPress={() => confirmPreferenceRemoval(agent, id)}
                    />
                  </Stack>
                ))
              ) : (
                <AppText muted>
                  Save a preference from a conversation’s recap to use it again with this agent.
                </AppText>
              )}
            </Disclosure>
            {Boolean(memoryError) && <AppText accessibilityRole="alert">{memoryError}</AppText>}
          </Card>
        )}
        <Stack>
          <SectionHeader title="Previous conversations" />
          <SessionList
            key={agent.id}
            agentId={agent.id}
            emptyState={
              <AppText muted>
                Your first conversation starts from this agent&apos;s purpose.
              </AppText>
            }
          />
        </Stack>
        {localStorage && !agent.archived && (
          <Button label="Archive agent" variant="secondary" onPress={() => changeArchive(agent)} />
        )}
        {Boolean(archiveError) && <AppText accessibilityRole="alert">{archiveError}</AppText>}
        {localStorage && (
          <Action label="Delete agent" variant="danger" onPress={() => confirmDelete(agent)} />
        )}
        {Boolean(deleteError) && <AppText accessibilityRole="alert">{deleteError}</AppText>}
      </Screen>
      {editing && (
        <AgentBriefEditor
          agent={editing}
          onClose={() => setEditing(null)}
          {...(localStorage
            ? {
                durable: {
                  ...(editDraft ? { draft: editDraft } : {}),
                  save: (brief, expected, modelId) =>
                    saveAgentEdit(editing.id, editing.revision, brief, expected, modelId),
                  discard: (expected) => discardAgentEdit(editing.id, expected),
                  practiceOpen,
                  canSuggest: () => !practiceIsOpen(store.getSnapshot()),
                },
              }
            : {})}
          onApply={(brief, mode, saved) => {
            const result =
              localStorage && saved
                ? publishAgentEdit(editing.id, saved, mode)
                : applyBriefEdit(editing.id, editing.revision, brief, mode);
            if (result.ok) {
              setEditing(null);
              if (result.value.id !== agent.id)
                router.replace({
                  pathname: '/agents/[agentId]',
                  params: { agentId: result.value.id },
                });
            }
            return result;
          }}
        />
      )}
      {editingNotes?.id === agent.id && (
        <NotesEditor
          initialValue={editingNotes.notes}
          localStorage={localStorage}
          onClose={() => setEditingNotes(null)}
          onSave={(notes) => saveNotes(editingNotes.id, notes, editingNotes.notes_revision)}
        />
      )}
    </>
  );
}
