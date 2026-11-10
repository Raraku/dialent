import type { ReactNode } from 'react';
import type { AgentBrief, Intention, Result } from '@/domain/contracts';
import type { BriefConfiguration } from '@/domain/brief-revision';
import { Disclosure, SectionHeader } from '@/ui/controls';
import { AppText, Card, Stack } from '@/ui/primitives';
import { fonts, useTheme } from '@/ui/theme';
import { Pressable, StyleSheet, View } from 'react-native';

const intentions = [
  { value: 'build', label: 'Build', description: 'Explore concepts' },
  { value: 'refresh', label: 'Refresh', description: 'Recall key ideas' },
  { value: 'prepare', label: 'Prepare', description: 'Rehearse a scenario' },
] as const;

function Segments<T extends string | number>({
  label,
  value,
  options,
  onChange,
  filled = false,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; description?: string }[];
  onChange: (value: T) => void;
  filled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[
        segmentStyles.group,
        filled ? { gap: 8 } : { padding: 4, backgroundColor: colors.inset },
      ]}
    >
      {options.map((option) => {
        const checked = value === option.value;
        const color = checked ? (filled ? colors.onAccent : colors.accent) : colors.secondary;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked }}
            aria-checked={checked}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              segmentStyles.segment,
              {
                backgroundColor: checked
                  ? filled
                    ? colors.accent
                    : colors.surface
                  : filled
                    ? colors.soft
                    : 'transparent',
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <AppText kind="label" style={{ fontSize: 13, color, textAlign: 'center' }}>
              {option.label}
            </AppText>
            {option.description && (
              <AppText
                kind="caption"
                style={{
                  color,
                  textAlign: 'center',
                  fontSize: 10,
                  lineHeight: 13,
                  fontFamily: fonts.semibold,
                }}
              >
                {option.description}
              </AppText>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

export function IntentionSelector({
  value,
  onChange,
}: {
  value: Intention;
  onChange: (value: Intention) => void;
}) {
  return (
    <Segments
      label="Conversation intention"
      value={value}
      onChange={onChange}
      options={intentions}
    />
  );
}

export function SessionLengthPicker({
  value,
  onChange,
}: {
  value: 5 | 10 | 15;
  onChange: (value: 5 | 10 | 15) => void;
}) {
  return (
    <Segments
      label="Target length"
      value={value}
      onChange={onChange}
      filled
      options={[
        { value: 5, label: '5 min' },
        { value: 10, label: '10 min' },
        { value: 15, label: '15 min' },
      ]}
    />
  );
}

const segmentStyles = StyleSheet.create({
  group: { flexDirection: 'row', gap: 4, borderRadius: 12 },
  segment: {
    flex: 1,
    minWidth: 0,
    borderRadius: 10,
    minHeight: 44,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
});

function BriefSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack style={{ gap: 6 }}>
      <AppText kind="eyebrow" muted>
        {label}
      </AppText>
      {children}
    </Stack>
  );
}
function RevisionDetails({ read }: { read: () => Result<BriefConfiguration> }) {
  const configuration = read();
  if (!configuration.ok)
    return <AppText accessibilityRole="alert">{configuration.error.message}</AppText>;
  const { revision, templateVersion, rendererVersion, draftingModel, configHash, compiledPrompt } =
    configuration.value;
  return (
    <>
      <AppText>
        Revision {revision} · Template {templateVersion} · Renderer {rendererVersion}
      </AppText>
      {draftingModel && <AppText>Configured drafting model · {draftingModel}</AppText>}
      <BriefSection label="Prompt fingerprint (SHA-256)">
        <AppText kind="caption" selectable>
          {configHash}
        </AppText>
      </BriefSection>
      <Disclosure title="Read compiled instructions">
        <AppText selectable>{compiledPrompt}</AppText>
      </Disclosure>
    </>
  );
}

export function AgentBriefCard({
  brief,
  onEdit,
  editLabel = 'Edit brief',
  readConfiguration,
}: {
  brief: AgentBrief;
  onEdit?: () => void;
  editLabel?: string;
  readConfiguration?: () => Result<BriefConfiguration>;
}) {
  return (
    <Card>
      <SectionHeader
        title="Your agent brief"
        {...(onEdit ? { action: { label: editLabel, onPress: onEdit } } : {})}
      />
      <BriefSection label="Your purpose">
        <AppText>{brief.primary_objective}</AppText>
      </BriefSection>
      <BriefSection label="How we'll talk">
        <AppText>
          {brief.approach.preferences.length
            ? brief.approach.preferences.join(' ')
            : 'Useful questions, explanations when needed, and space to explore.'}
        </AppText>
      </BriefSection>
      <BriefSection label="First conversation · Suggested">
        <AppText>{brief.first_conversation.focus}</AppText>
        <AppText kind="caption" muted>
          {brief.first_conversation.opening_question}
        </AppText>
      </BriefSection>
      <Disclosure title="Area, scope, and situation">
        <BriefSection label="Knowledge area">
          <AppText>{brief.knowledge_area}</AppText>
        </BriefSection>
        {brief.scope.include.length > 0 && (
          <BriefSection label="Subjects to explore">
            {brief.scope.include.map((item) => (
              <AppText key={item}>• {item}</AppText>
            ))}
          </BriefSection>
        )}
        {brief.scope.exclude.length > 0 && (
          <BriefSection label="Outside this agent's scope">
            {brief.scope.exclude.map((item) => (
              <AppText key={item}>• {item}</AppText>
            ))}
          </BriefSection>
        )}
        <BriefSection label="Starting point">
          <AppText muted>
            {brief.starting_point ??
              'Not specified. We can find a useful starting point in conversation.'}
          </AppText>
        </BriefSection>
        <BriefSection label="Preparation situation">
          <AppText muted>
            {brief.scenario?.situation ?? 'Add one when you choose Prepare for a conversation.'}
          </AppText>
        </BriefSection>
      </Disclosure>
      {readConfiguration && (
        <Disclosure title="Accepted revision details">
          <RevisionDetails read={readConfiguration} />
        </Disclosure>
      )}
    </Card>
  );
}
