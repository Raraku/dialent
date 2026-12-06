import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import type { Agent } from '@/domain/contracts';
import { View } from 'react-native';
import { AgentBriefEditor, NotesEditor } from '@/features/agents/brief-editor';
import { practiceIsOpen } from '@/features/agents/use-draft-dictation';
import { AgentAttachmentsEditor } from '@/features/conversations/conversation-attachments';
import { usePreview } from '@/preview/store';
import { AppText, Screen } from '@/ui/primitives';
import { Group, ListRow, MissingRecord, pageStyles } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';
export default function AgentBriefScreen() {
  const { agentId, edit, notes } = useLocalSearchParams<{
    agentId: string;
    edit?: string;
    notes?: string;
  }>();
  const store = usePreview();
  const agent = store.agents.find((item) => item.id === agentId);
  const [editing, setEditing] = useState<Agent | null>(edit === '1' ? (agent ?? null) : null);
  const [editingNotes, setEditingNotes] = useState<Agent | null>(
    notes === '1' ? (agent ?? null) : null,
  );
  const [editingAttachments, setEditingAttachments] = useState<Agent | null>(null);
  const { colors } = useTheme();
  if (!agent)
    return (
      <Screen>
        <MissingRecord />
      </Screen>
    );
  const draft = store.agentEdits[agent.id];
  const fields = [
    ['Purpose', agent.brief.primary_objective],
    ['How we’ll talk', agent.brief.approach.preferences.join('\n')],
    ['First conversation', agent.brief.first_conversation.focus],
    ['Scope', agent.brief.scope.include.join('\n') || 'Follow the purpose above.'],
    ['Outside the scope', agent.brief.scope.exclude.join('\n')],
    ['Starting point', agent.brief.starting_point],
    ['The situation', agent.brief.scenario?.situation],
  ];
  return (
    <>
      <Screen>
        <View style={{ gap: 6 }}>
          <AppText kind="caption" muted>
            {agent.brief.knowledge_area}
          </AppText>
          <AppText kind="title">{agent.brief.name}</AppText>
        </View>
        {fields
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <View key={label} style={[pageStyles.dividerSection, { borderColor: colors.border }]}>
              <AppText kind="caption" muted>
                {label}
              </AppText>
              <AppText kind={label === 'Purpose' ? 'subheading' : 'body'}>{value}</AppText>
            </View>
          ))}
        <Group>
          {!agent.archived && (
            <ListRow
              label={draft ? 'Resume brief edit' : 'Edit brief'}
              icon="pencil-outline"
              onPress={() => setEditing(agent)}
            />
          )}
          <ListRow
            label="Notes"
            value={agent.notes ? 'Read or edit' : 'Add notes'}
            icon="document-text-outline"
            onPress={() => setEditingNotes(agent)}
          />
          <ListRow
            label="Attachments"
            value={agent.attachments?.length ? String(agent.attachments.length) : 'Add files'}
            icon="attach-outline"
            onPress={() => setEditingAttachments(agent)}
            last
          />
        </Group>
        {Boolean(agent.notes) && <AppText>{agent.notes}</AppText>}
        {agent.attachments?.map((file, index) => (
          <AppText key={index} kind="caption" muted>
            {file.name}
          </AppText>
        ))}
      </Screen>
      {editing && (
        <AgentBriefEditor
          agent={editing}
          onClose={() => setEditing(null)}
          {...(store.localStorage
            ? {
                durable: {
                  ...(draft ? { draft } : {}),
                  save: (brief, expected, modelId) =>
                    store.saveAgentEdit(editing.id, editing.revision, brief, expected, modelId),
                  discard: (expected) => store.discardAgentEdit(agent.id, expected),
                  practiceOpen: practiceIsOpen(store),
                  canSuggest: () => !practiceIsOpen(store.getSnapshot()),
                },
              }
            : {})}
          onApply={(brief, mode, saved) => {
            const result =
              store.localStorage && saved
                ? store.publishAgentEdit(agent.id, saved, mode)
                : store.applyBriefEdit(editing.id, editing.revision, brief, mode);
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
          initialValue={editingNotes.notes}
          localStorage={store.localStorage}
          onClose={() => setEditingNotes(null)}
          onSave={(value) => store.saveNotes(editingNotes.id, value, editingNotes.notes_revision)}
        />
      )}
      {editingAttachments && (
        <AgentAttachmentsEditor
          attachments={editingAttachments.attachments ?? []}
          localStorage={store.localStorage}
          onClose={() => setEditingAttachments(null)}
          onSave={(files) =>
            store.saveAgentAttachments(editingAttachments.id, files, editingAttachments)
          }
        />
      )}
    </>
  );
}
