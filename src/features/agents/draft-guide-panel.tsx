import { useState, type ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { draftQuestion, type DraftDetails, type GoalOption } from '@/domain/draft-guidance';
import type { EndpointIdentity } from '@/services/inference/configured-provider';
import { ToggleRow } from '@/ui/controls';
import { AppText, Button, Notice, Stack } from '@/ui/primitives';
import { Symbol, TextLink } from '@/ui/repartee';
import { fonts, useTheme } from '@/ui/theme';
export type DraftGuideProps = {
  details: DraftDetails;
  endpoint: EndpointIdentity | null | undefined;
  pending: boolean;
  error: string;
  needsProvider: boolean;
  answer: string;
  answerPrompt?: string | undefined;
  onAnswer: (value: string) => void;
  includeNotes: boolean;
  hasNotes: boolean;
  onIncludeNotes: (value: boolean) => void;
  onConnect: () => void;
  onRequest: () => void;
  onChoose: (option: GoalOption) => void;
  onCancel: () => void;
  captureBusy: boolean;
  practiceOpen: boolean;
  answerVoice?: ReactNode;
  section?: 'question' | 'composer' | 'all';
};
export function DraftGuidePanel({
  details,
  endpoint,
  pending,
  error,
  needsProvider,
  answer,
  answerPrompt = 'Type your answer…',
  onAnswer,
  includeNotes,
  hasNotes,
  onIncludeNotes,
  onConnect,
  onRequest,
  onChoose,
  onCancel,
  captureBusy,
  practiceOpen,
  answerVoice,
  section = 'all',
}: DraftGuideProps) {
  const { colors } = useTheme();
  const [voice, setVoice] = useState(false);
  const question = draftQuestion(details.guidance);
  const options = details.guidance?.goal_options ?? [];
  const locked = pending || captureBusy || practiceOpen;
  if (section === 'composer' && (!endpoint || options.length)) return null;
  return (
    <Stack style={{ gap: 18 }}>
      {section !== 'composer' && (
        <>
          {pending ? (
            <>
              <AppText kind="heading">Shaping your agent…</AppText>
              <TextLink label="Cancel request" onPress={onCancel} />
            </>
          ) : (
            <AppText kind="heading" style={{ fontSize: 28, lineHeight: 35 }}>
              {question ||
                (details.guidance
                  ? 'That’s enough to draft your agent. Review it, or keep refining.'
                  : 'Shape a partner around your goal.')}
            </AppText>
          )}
          {options.map((option) => (
            <Pressable
              key={option.primary_objective}
              disabled={locked}
              accessibilityRole="button"
              accessibilityState={{
                selected: details.selectedGoal?.primary_objective === option.primary_objective,
              }}
              onPress={() => onChoose(option)}
              style={{
                backgroundColor: colors.surface,
                borderColor: colors.outline,
                borderWidth: 1,
                borderRadius: 18,
                padding: 16,
                gap: 6,
              }}
            >
              <AppText kind="caption" muted>
                {option.knowledge_area}
              </AppText>
              <AppText kind="subheading">{option.primary_objective}</AppText>
            </Pressable>
          ))}
          {options.length > 0 && (
            <>
              <AppText kind="caption" muted>
                The other goal stays saved as a draft.
              </AppText>
              <Button
                label="Continue with selected goal"
                disabled={locked || !endpoint || !details.selectedGoal}
                onPress={onRequest}
              />
            </>
          )}
          {endpoint === null && (
            <>
              <AppText muted>
                Your goal is saved on this phone. Connect your AI provider to shape the agent
                together, or edit its brief yourself.
              </AppText>
              <Button label="Connect AI" disabled={captureBusy} onPress={onConnect} />
            </>
          )}
          {endpoint && needsProvider && (
            <Button
              label="Review credits or connection"
              disabled={captureBusy}
              onPress={onConnect}
            />
          )}
          {endpoint === undefined && (
            <AppText kind="caption" muted>
              Checking your AI connection…
            </AppText>
          )}
          {Boolean(error) && <Notice title="Could not update your draft">{error}</Notice>}
        </>
      )}
      {section !== 'question' && endpoint && options.length === 0 && (
        <>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              borderWidth: 1,
              borderColor: colors.outline,
              backgroundColor: colors.surface,
              borderRadius: 28,
              paddingLeft: 18,
              paddingRight: 6,
              minHeight: 56,
              gap: 8,
            }}
          >
            <TextInput
              accessibilityLabel="Your answer"
              placeholder={answerPrompt}
              placeholderTextColor={colors.secondary}
              value={answer}
              onChangeText={onAnswer}
              editable={!locked}
              multiline
              maxLength={2000}
              style={{
                flex: 1,
                color: colors.text,
                fontFamily: fonts.sans,
                fontSize: 15,
                lineHeight: 22,
                paddingVertical: 12,
                maxHeight: 100,
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={answer.trim() ? 'Send answer' : 'Speak your answer'}
              disabled={locked}
              onPress={answer.trim() ? onRequest : () => setVoice((value) => !value)}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: colors.accent,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: locked ? 0.4 : 1,
              }}
            >
              <Symbol name={answer.trim() ? 'arrow-up' : 'mic'} color={colors.onAccent} />
            </Pressable>
          </View>
          {voice && answerVoice}
          {!details.guidance && !answer.trim() && (
            <Button label="Suggest a brief" disabled={locked} onPress={onRequest} />
          )}
          {hasNotes && (
            <ToggleRow
              label="Include notes"
              value={includeNotes}
              onChange={onIncludeNotes}
              disabled={locked}
              detail="Relevant notes go to your AI provider with this request."
            />
          )}
        </>
      )}
      {practiceOpen && (
        <AppText kind="caption" muted>
          End the current conversation before requesting draft help.
        </AppText>
      )}
    </Stack>
  );
}
