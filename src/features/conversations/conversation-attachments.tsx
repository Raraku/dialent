import { useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import {
  attachmentCountLimit,
  attachmentProblem,
  attachmentTextLimit,
  type PickedAttachment,
} from '@/services/practice/attachments';
import { attachmentFormats, pickContextFile } from '@/services/practice/pick-context-file';
import { AppText, Field, Notice, Stack } from '@/ui/primitives';
import { useTheme } from '@/ui/theme';

export type AttachmentDraft = PickedAttachment & { id: number };

export function ConversationAttachments({
  files,
  onChange,
  onPicking,
  picking,
  disabled,
  preview,
}: {
  files: AttachmentDraft[];
  onChange: (files: AttachmentDraft[]) => void;
  onPicking: (picking: boolean) => void;
  picking: boolean;
  disabled: boolean;
  preview: boolean;
}) {
  const { colors } = useTheme();
  const nextId = useRef(0);
  const pending = useRef(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState('');
  const problem = attachmentProblem(files);
  const full = files.length >= attachmentCountLimit;
  const locked = disabled || picking;

  async function add() {
    if (pending.current || locked || full) return;
    pending.current = true;
    onPicking(true);
    setError('');
    try {
      const file = await pickContextFile();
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
        <Ionicons accessible={false} color={colors.accent} name="attach-outline" />
        <AppText kind="label" style={{ color: colors.accent }}>
          {picking ? 'Reading attachment…' : 'Add attachment'}
        </AppText>
      </Pressable>
      {files.length ? (
        <>
          <AppText kind="caption" muted>
            {preview
              ? 'Review the extracted text in this preview.'
              : 'Your AI provider receives these filenames and excerpts for this conversation.'}
          </AppText>
          <View
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderWidth: 1,
              borderRadius: 16,
            }}
          >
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
                    <Ionicons
                      accessible={false}
                      color={colors.accent}
                      name="document-text-outline"
                      size={17}
                    />
                    <View style={{ flex: 1, paddingVertical: 8 }}>
                      <AppText numberOfLines={2}>{file.name}</AppText>
                      {file.excerpt && (
                        <AppText kind="caption" muted>
                          Excerpt
                        </AppText>
                      )}
                    </View>
                    <Ionicons
                      accessible={false}
                      color={colors.accent}
                      name={editing === file.id ? 'chevron-up' : 'chevron-down'}
                      size={16}
                    />
                  </Pressable>
                  {!locked && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${file.name}`}
                      style={{
                        width: 48,
                        height: 48,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      onPress={() => {
                        onChange(files.filter((item) => item.id !== file.id));
                        if (editing === file.id) setEditing(null);
                      }}
                    >
                      <Ionicons accessible={false} name="close" size={20} color={colors.text} />
                    </Pressable>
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
                      maxLength={attachmentTextLimit}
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
          </View>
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
