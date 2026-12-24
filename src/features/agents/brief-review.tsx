import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AgentBrief } from '@/domain/contracts';
import { fieldOrigin, type DraftDetails } from '@/domain/draft-guidance';
import { AppText, Button, Notice, Stack } from '@/ui/primitives';
import { Group, ListRow, TextLink } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';
export function BriefReview({
  brief,
  draftDetails,
  notes,
  error,
  saved,
  localStorage,
  onRefine,
  onEditBrief,
  onSave,
  onCreate,
}: {
  brief: AgentBrief;
  draftDetails: DraftDetails | undefined;
  notes: string;
  error: string;
  saved: boolean;
  localStorage: boolean;
  onRefine: () => void;
  onEditBrief: () => void;
  onSave: () => void;
  onCreate: () => void;
}) {
  const { colors } = useTheme();
  const [showDetails, setShowDetails] = useState(false);
  const attachments = draftDetails?.attachments ?? [];
  const section = (label: string, content: React.ReactNode, path?: string) => (
    <View
      style={{
        borderTopWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        paddingVertical: 18,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <AppText kind="caption" muted>
          {label}
        </AppText>
        {path && fieldOrigin(draftDetails, path, 'Suggested') === 'Suggested' && (
          <View
            style={{
              backgroundColor: colors.inset,
              borderRadius: 6,
              paddingHorizontal: 7,
              paddingVertical: 2,
            }}
          >
            <AppText kind="caption" muted style={{ fontSize: 11 }}>
              Suggested
            </AppText>
          </View>
        )}
      </View>
      {content}
    </View>
  );
  return (
    <>
      <View style={{ gap: 5 }}>
        <AppText kind="caption" muted>
          {brief.knowledge_area}
        </AppText>
        <AppText kind="title">{brief.name}</AppText>
      </View>
      <View>
        {section(
          'Purpose',
          <AppText kind="subheading">{brief.primary_objective}</AppText>,
          'primary_objective',
        )}
        {section(
          'How you’ll talk',
          <AppText>{brief.approach.preferences.join(' ')}</AppText>,
          'approach',
        )}
        {section(
          'First conversation',
          <Stack style={{ gap: 6 }}>
            <AppText>{brief.first_conversation.focus}</AppText>
            <AppText kind="caption" muted>
              {brief.default_intention[0]!.toUpperCase() + brief.default_intention.slice(1)} · 10
              min
            </AppText>
          </Stack>,
          'first_conversation.focus',
        )}
      </View>
      <Group>
        <ListRow
          label="More details"
          icon="list-outline"
          expanded={showDetails}
          last={showDetails}
          onPress={() => setShowDetails((value) => !value)}
        />
        {showDetails && (
          <View
            style={{
              paddingHorizontal: 16,
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderColor: colors.border,
            }}
          >
            {section(
              'Opening question',
              <AppText>{brief.first_conversation.opening_question}</AppText>,
            )}
            {brief.starting_point &&
              section('Starting point', <AppText>{brief.starting_point}</AppText>)}
            {brief.scenario &&
              section('The situation', <AppText>{brief.scenario.situation}</AppText>)}
            {brief.scope.include.length > 0 &&
              section(
                'In scope',
                brief.scope.include.map((item) => <AppText key={item}>{item}</AppText>),
              )}
            {brief.scope.exclude.length > 0 &&
              section(
                'Outside the scope',
                brief.scope.exclude.map((item) => <AppText key={item}>{item}</AppText>),
              )}
            {notes.trim() && section('Notes', <AppText>{notes}</AppText>)}
            {attachments.length > 0 &&
              section(
                'Attachments',
                attachments.map(({ name }, index) => (
                  <AppText key={`${index}:${name}`}>{name}</AppText>
                )),
              )}
          </View>
        )}
        <ListRow label="Edit brief details" icon="pencil-outline" onPress={onEditBrief} last />
      </Group>
      <View style={{ flexGrow: 1, minHeight: 20 }} />
      {Boolean(error) && <Notice title="Could not create this agent">{error}</Notice>}
      {saved && (
        <TextLink
          label={localStorage ? 'Draft saved on this phone' : 'Draft saved in this preview'}
          onPress={onSave}
        />
      )}
      <Stack style={{ alignItems: 'stretch', gap: 4 }}>
        <Button label="Create agent" onPress={onCreate} />
        <View style={{ alignItems: 'center' }}>
          <TextLink label="Refine by talking" onPress={onRefine} />
        </View>
      </Stack>
    </>
  );
}
