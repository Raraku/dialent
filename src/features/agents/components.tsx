import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Agent, AgentBrief, Intention } from '@/domain/contracts';
import { ChoiceGroup, Disclosure, SectionHeader } from '@/ui/controls';
import { AppText, Card, Chip, Row, Stack } from '@/ui/primitives';
import { useTheme } from '@/ui/theme';

export const intentionOptions = [
  {
    value: 'build',
    label: 'Build',
    description: 'Explore ideas together, with explanations when useful.',
    icon: 'bulb-outline',
  },
  {
    value: 'refresh',
    label: 'Refresh',
    description: 'Bring familiar ideas back to mind and find a new angle.',
    icon: 'refresh-outline',
  },
  {
    value: 'prepare',
    label: 'Prepare',
    description: 'Rehearse a situation with questions and follow-ups.',
    icon: 'chatbubble-ellipses-outline',
  },
] as const;
export function IntentionSelector({
  value,
  onChange,
}: {
  value: Intention;
  onChange: (value: Intention) => void;
}) {
  return (
    <ChoiceGroup
      label="Conversation approach"
      value={value}
      onChange={onChange}
      options={intentionOptions}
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
    <ChoiceGroup
      label="Conversation length"
      value={value}
      onChange={onChange}
      options={
        [
          { value: 5, label: '5 min' },
          { value: 10, label: '10 min' },
          { value: 15, label: '15 min' },
        ] as const
      }
      compact
    />
  );
}
export function AgentCard({
  agent,
  nextFocus,
  onPress,
}: {
  agent: Agent;
  nextFocus: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const intention = intentionOptions.find((item) => item.value === agent.brief.default_intention)!;
  return (
    <Card label={`Open ${agent.brief.name}`} onPress={onPress}>
      <Row>
        <Ionicons
          accessible={false}
          aria-hidden={true}
          name={intention.icon}
          size={22}
          color={colors.accent}
        />
        <Chip label={intention.label === 'Build' ? 'Build familiarity' : intention.label} />
      </Row>
      <AppText kind="heading">{agent.brief.name}</AppText>
      <AppText>{agent.brief.primary_objective}</AppText>
      <AppText kind="caption" muted>
        {nextFocus}
      </AppText>
      <AppText kind="caption" style={{ color: colors.accent, fontWeight: '600' }}>
        Open agent →
      </AppText>
    </Card>
  );
}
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
export function AgentBriefCard({ brief, onEdit }: { brief: AgentBrief; onEdit?: () => void }) {
  return (
    <Card>
      <SectionHeader
        title="Your agent brief"
        {...(onEdit ? { action: { label: 'Edit brief', onPress: onEdit } } : {})}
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
    </Card>
  );
}
