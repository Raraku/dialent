import { Pressable, StyleSheet, View } from 'react-native';
import type { Session } from '@/domain/contracts';
import { recapStatus } from '@/domain/recap-status';
import { AppText } from '@/ui/primitives';
import { Symbol } from '@/ui/repartee';
import { fonts, useTheme } from '@/ui/theme';
export function SessionCard({
  session,
  agentName,
  historicalPurpose,
  onPress,
}: {
  session: Session;
  agentName: string;
  historicalPurpose?: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const date = new Date(session.started_at).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  const intention = session.intention[0]!.toUpperCase() + session.intention.slice(1);
  const length =
    session.active_seconds < 60
      ? `${session.active_seconds}s`
      : `${Math.floor(session.active_seconds / 60)} min`;
  const status = recapStatus(session);
  const states = [
    intention,
    ...(session.status === 'interrupted' ? ['Ended early'] : []),
    status === 'ready'
      ? session.recap?.coverage === 'partial'
        ? 'Partial recap'
        : 'Recap'
      : status === 'pending'
        ? 'Writing recap'
        : status === 'not_applicable'
          ? 'No recap'
          : 'Recap unavailable',
    ...(session.save_transcript && !session.transcript_deleted ? ['Transcript'] : []),
    ...(historicalPurpose ? ['Earlier brief'] : []),
  ];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${agentName} conversation: ${session.focus}`}
      onPress={onPress}
      style={({ pressed }) => ({
        borderTopWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        paddingVertical: 17,
        gap: 8,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText kind="caption" muted>
          {date}
        </AppText>
        <AppText kind="caption" muted>
          {length}
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <AppText style={{ flex: 1, fontFamily: fonts.serifRegular, fontSize: 22, lineHeight: 28 }}>
          {session.focus}
        </AppText>
        <Symbol name="chevron-forward" size={16} color={colors.secondary} />
      </View>
      <AppText kind="caption" muted>
        {states.join(' · ')}
      </AppText>
    </Pressable>
  );
}
