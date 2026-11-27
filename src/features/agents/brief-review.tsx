import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { AgentBrief } from '@/domain/contracts';
import { fieldOrigin, type DraftDetails } from '@/domain/draft-guidance';
import { AppText, Button, Notice, Stack } from '@/ui/primitives';
import { Symbol, TextLink } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';
export function BriefReview({
  brief,
  draftDetails,
  notes,
  error,
  saved,
  localStorage,
  onRefine,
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
  onSave: () => void;
  onCreate: () => void;
}) {
  const { colors } = useTheme();
  const [details, setDetails] = useState(false);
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Edit agent name and brief"
          onPress={onRefine}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}
        >
          <AppText kind="title" style={{ flex: 1 }}>
            {brief.name}
          </AppText>
          <Symbol name="pencil" size={17} color={colors.secondary} />
        </Pressable>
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
          'first_conversation',
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: details }}
          onPress={() => setDetails((value) => !value)}
          style={{
            minHeight: 54,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <AppText style={{ flex: 1 }}>More details</AppText>
          <AppText kind="caption" muted>
            Scope, notes
          </AppText>
          <Symbol
            name={details ? 'chevron-down' : 'chevron-forward'}
            size={16}
            color={colors.secondary}
          />
        </Pressable>
        {details && (
          <Stack style={{ paddingVertical: 18 }}>
            <AppText kind="caption" muted>
              Opening question
            </AppText>
            <AppText>{brief.first_conversation.opening_question}</AppText>
            {brief.starting_point && <AppText>Starting point · {brief.starting_point}</AppText>}
            {brief.scenario && <AppText>The situation · {brief.scenario.situation}</AppText>}
            <AppText kind="caption" muted>
              In scope
            </AppText>
            {brief.scope.include.length ? (
              brief.scope.include.map((item) => <AppText key={item}>{item}</AppText>)
            ) : (
              <AppText>Start from your purpose and refine as needed.</AppText>
            )}
            {brief.scope.exclude.length > 0 && (
              <AppText kind="caption" muted>
                Outside the scope
              </AppText>
            )}
            {brief.scope.exclude.map((item) => (
              <AppText key={item}>{item}</AppText>
            ))}
            <AppText kind="caption" muted>
              Notes
            </AppText>
            <AppText>{notes || 'No notes added.'}</AppText>
          </Stack>
        )}
      </View>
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
