import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import type { Session } from '@/domain/contracts';
import { intentionOptions } from '@/features/agents/components';
import { Disclosure, IconButton } from '@/ui/controls';
import { AppText, Button, Card, Chip, Notice, Row, Stack } from '@/ui/primitives';
import { useTheme } from '@/ui/theme';

export function SessionCard({
  session,
  agentName,
  onPress,
}: {
  session: Session;
  agentName: string;
  onPress: () => void;
}) {
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(
    new Date(session.started_at),
  );
  const intention = intentionOptions.find((item) => item.value === session.intention)!.label;
  return (
    <Card label={`Read ${agentName} recap`} onPress={onPress}>
      <Chip label={`${intention} · ${Math.round(session.active_seconds / 60)} min`} />
      <AppText kind="heading">{agentName}</AppText>
      <AppText>{session.focus}</AppText>
      <AppText kind="caption" muted>
        {date} · {session.recap ? 'Recap saved' : 'Recap unavailable'} · Transcript{' '}
        {session.save_transcript ? 'on' : 'off'}
      </AppText>
    </Card>
  );
}
export function ConversationStatus({ paused, muted }: { paused: boolean; muted: boolean }) {
  const { colors } = useTheme();
  return (
    <Notice
      title={
        paused
          ? 'Paused · Audio off'
          : muted
            ? 'Microphone muted · Preview'
            : 'Preview only · Microphone off'
      }
    >
      <Row>
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: paused ? colors.secondary : colors.accent,
          }}
        />
        <AppText kind="caption">No audio is being captured or played.</AppText>
      </Row>
    </Notice>
  );
}
export function ConversationControls({
  paused,
  muted,
  onPause,
  onMute,
  onInterrupt,
  onEnd,
}: {
  paused: boolean;
  muted: boolean;
  onPause: () => void;
  onMute: () => void;
  onInterrupt: () => void;
  onEnd: () => void;
}) {
  return (
    <Stack>
      <Row>
        <IconButton
          label={muted ? 'Unmute preview' : 'Mute preview'}
          icon={muted ? 'mic-off-outline' : 'mic-outline'}
          selected={muted}
          onPress={onMute}
        />
        <IconButton
          label="Interrupt preview"
          icon="hand-left-outline"
          disabled={paused}
          onPress={onInterrupt}
        />
        <View style={{ flex: 1 }}>
          <Button
            label={paused ? 'Resume preview' : 'Pause preview'}
            variant="secondary"
            onPress={onPause}
          />
        </View>
      </Row>
      <Button label="End preview" onPress={onEnd} />
    </Stack>
  );
}
export function TranscriptPanel({ opening }: { opening: string }) {
  return (
    <Card>
      <Disclosure title="Example transcript">
        <Chip label="Authored sample" />
        <AppText kind="caption" muted>
          Only an example opening is shown. This is not a recording or a saved conversation.
        </AppText>
        <View style={{ gap: 8 }}>
          <AppText kind="eyebrow" muted>
            Partner
          </AppText>
          <AppText>{opening}</AppText>
        </View>
      </Disclosure>
    </Card>
  );
}
export function RecapSection({
  title,
  items,
  icon,
}: {
  title: string;
  items: readonly string[];
  icon: 'layers-outline' | 'sparkles-outline' | 'help-circle-outline' | 'arrow-forward-outline';
}) {
  const { colors } = useTheme();
  if (!items.length) return null;
  return (
    <Card>
      <Row>
        <Ionicons
          accessible={false}
          aria-hidden={true}
          name={icon}
          size={22}
          color={colors.accent}
        />
        <AppText kind="heading">{title}</AppText>
      </Row>
      {items.map((item, index) => (
        <Row key={`${index}-${item}`}>
          <AppText style={{ flex: 1 }}>{item}</AppText>
        </Row>
      ))}
    </Card>
  );
}
