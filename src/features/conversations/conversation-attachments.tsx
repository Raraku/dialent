import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  attachmentCountLimit,
  savedAttachmentsSchema,
  savedAttachmentTextLimit,
  type SavedAttachment,
} from '@/domain/attachments';
import type { Result } from '@/domain/contracts';
import {
  attachmentProblem,
  attachmentTextLimit,
  type PickedAttachment,
} from '@/services/practice/attachments';
import { attachmentFormats, pickContextFile } from '@/services/practice/pick-context-file';
import { AppText, Button, Field, Notice, Stack } from '@/ui/primitives';
import { BottomSheet, CircleButton, Group, Symbol } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';

export type AttachmentDraft = PickedAttachment & { id: number };

export function ConversationAttachments({
  files,
  onChange,
  onPicking,
  picking,
  disabled,
  preview,
  saved = false,
}: {
  files: AttachmentDraft[];
  onChange: (files: AttachmentDraft[]) => void;
  onPicking: (picking: boolean) => void;
  picking: boolean;
  disabled: boolean;
  preview: boolean;
  saved?: boolean;
}) {
  const { colors } = useTheme();
  const nextId = useRef(Math.max(0, ...files.map(({ id }) => id)));
  const pending = useRef(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState('');
  const textLimit = saved ? savedAttachmentTextLimit : attachmentTextLimit;
  const problem = saved ? null : attachmentProblem(files);
  const full = files.length >= attachmentCountLimit;
  const locked = disabled || picking;

  async function add() {
    if (pending.current || locked || full) return;
    pending.current = true;
    onPicking(true);
    setError('');
    try {
      const file = await pickContextFile(textLimit);
      if (file) {
        const id = ++nextId.current;
        onChange([...files, { ...file, id }]);
        setEditing(id);
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not attach this file. Try again.');
    } finally {
      pending.current = false;
      onPicking(false);
    }
  }

  return (
    <Stack style={{ gap: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Add attachment"
        accessibilityState={{ disabled: locked || full, busy: picking }}
        disabled={locked || full}
        onPress={() => void add()}
        style={({ pressed }) => ({
          alignSelf: 'flex-start',
          minHeight: 44,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          opacity: locked || full ? 0.6 : pressed ? 0.7 : 1,
        })}
      >
        <Symbol name="attach-outline" />
        <AppText kind="label" style={{ color: colors.accent }}>
          {picking ? 'Reading attachment…' : 'Add attachment'}
        </AppText>
      </Pressable>
      {files.length ? (
        <>
          <AppText kind="caption" muted>
            {preview
              ? 'Review the extracted text in this preview.'
              : saved
                ? 'Your AI model can request passages from these files in any conversation with this agent.'
                : 'Your AI provider receives these filenames and excerpts for this conversation.'}
          </AppText>
          <Group>
            {files.map((file, index) => (
              <View
                key={file.id}
                style={{
                  borderBottomWidth: index < files.length - 1 ? 1 : 0,
                  borderColor: colors.border,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${editing === file.id ? 'Hide' : 'Review'} ${file.name}`}
                    accessibilityState={{ expanded: editing === file.id, disabled: locked }}
                    disabled={locked}
                    onPress={() => setEditing(editing === file.id ? null : file.id)}
                    style={({ pressed }) => ({
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      minHeight: 48,
                      gap: 8,
                      opacity: pressed ? 0.6 : 1,
                    })}
                  >
                    <Symbol name="document-text-outline" size={17} />
                    <View style={{ flex: 1, paddingVertical: 8 }}>
                      <AppText numberOfLines={2}>{file.name}</AppText>
                      {file.excerpt && (
                        <AppText kind="caption" muted>
                          Excerpt
                        </AppText>
                      )}
                    </View>
                    <Symbol name={editing === file.id ? 'chevron-up' : 'chevron-down'} size={16} />
                  </Pressable>
                  {!locked && (
                    <CircleButton
                      icon="close"
                      label={`Remove ${file.name}`}
                      onPress={() => {
                        onChange(files.filter((item) => item.id !== file.id));
                        if (editing === file.id) setEditing(null);
                      }}
                    />
                  )}
                </View>
                {editing === file.id && (
                  <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
                    <Field
                      label={`Context from ${file.name}`}
                      hideLabel
                      multiline
                      editable={!locked}
                      value={file.text}
                      maxLength={textLimit}
                      onChangeText={(text) =>
                        onChange(
                          files.map((item) => (item.id === file.id ? { ...item, text } : item)),
                        )
                      }
                      style={{ height: 124 }}
                    />
                  </View>
                )}
              </View>
            ))}
          </Group>
        </>
      ) : (
        <AppText kind="caption" muted>
          {attachmentFormats} Up to 10 MB per file.
        </AppText>
      )}
      {(error || problem) && <Notice title="Attachment">{error || problem}</Notice>}
    </Stack>
  );
}

export function AgentAttachmentsEditor({
  attachments,
  localStorage,
  onSave,
  onClose,
}: {
  attachments: readonly SavedAttachment[];
  localStorage: boolean;
  onSave: (files: SavedAttachment[]) => Result<void>;
  onClose: () => void;
}) {
  const [files, setFiles] = useState(() =>
    attachments.map((file, index) => ({ ...file, id: index + 1 })),
  );
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const prepared = savedAttachmentsSchema.safeParse(
    files.map(({ name, text, excerpt }) => ({ name, text, excerpt })),
  );
  return (
    <BottomSheet label="agent attachments" visible onClose={onClose}>
      <AppText kind="heading">Attachments</AppText>
      <AppText muted>
        {localStorage
          ? 'Save files for future conversations with this agent. Dialent keeps the extracted text on this phone.'
          : 'Saved attachments stay with this agent in the running preview.'}
      </AppText>
      <ConversationAttachments
        files={files}
        onChange={(next) => {
          setFiles(next);
          setError('');
        }}
        picking={picking}
        onPicking={setPicking}
        disabled={false}
        preview={!localStorage}
        saved
      />
      {(error || !prepared.success) && (
        <Notice title="Attachments">
          {error || 'Give each attachment some text or remove it.'}
        </Notice>
      )}
      <Button
        label="Save attachments"
        disabled={picking || !prepared.success}
        onPress={() => {
          if (!prepared.success) return;
          const result = onSave(prepared.data);
          if (result.ok) onClose();
          else setError(result.error.message);
        }}
      />
      <Button label="Cancel" variant="secondary" onPress={onClose} />
    </BottomSheet>
  );
}
