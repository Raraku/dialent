import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import type { Agent } from '@/domain/contracts';
import { nextFocus } from '@/domain/continuity';
import { AgentBriefCard } from '@/features/agents/components';
import { AgentBriefEditor, NotesEditor } from '@/features/agents/brief-editor';
import { SessionCard } from '@/features/conversations/components';
import { usePreview } from '@/preview/store';
import { Disclosure, SectionHeader } from '@/ui/controls';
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
  const { agents, sessions, applyBriefEdit, saveNotes, briefForSession } = usePreview();
  const [editing, setEditing] = useState<Agent | null>(null);
  const [editingNotes, setEditingNotes] = useState(false);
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
  const previous = sessions.filter((session) => session.agent_id === agent.id);
  return (
    <>
      <Screen>
        <PreviewNotice />
        <Stack>
          <Chip label={agent.brief.knowledge_area} />
          <AppText kind="title">{agent.brief.name}</AppText>
          <AppText>{agent.brief.primary_objective}</AppText>
        </Stack>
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
        <AgentBriefCard brief={agent.brief} onEdit={() => setEditing(agent)} />
        <Card>
          <SectionHeader
            title="Reference notes"
            action={{
              label: agent.notes ? 'Edit notes' : 'Add notes',
              onPress: () => setEditingNotes(true),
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
        <Stack>
          <SectionHeader title="Previous conversations" />
          {previous.length === 0 && (
            <AppText muted>Your first conversation starts from this agent&apos;s purpose.</AppText>
          )}
          {previous.map((session) => (
            <SessionCard
              key={session.id}
              session={session}
              agentName={briefForSession(session)?.name ?? agent.brief.name}
              onPress={() =>
                router.push({
                  pathname: '/sessions/[sessionId]/recap',
                  params: { sessionId: session.id },
                })
              }
            />
          ))}
        </Stack>
      </Screen>
      {editing && (
        <AgentBriefEditor
          agent={editing}
          onClose={() => setEditing(null)}
          onApply={(brief, mode) => {
            const result = applyBriefEdit(editing.id, editing.revision, brief, mode);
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
      {editingNotes && (
        <NotesEditor
          initialValue={agent.notes}
          onClose={() => setEditingNotes(false)}
          onSave={(notes) => saveNotes(agent.id, notes)}
        />
      )}
    </>
  );
}
