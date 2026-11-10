import type { Session } from '@/domain/contracts';
import { recapStatus } from '@/domain/recap-status';
import { AppText, Card, Chip } from '@/ui/primitives';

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
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(
    new Date(session.started_at),
  );
  const intention = session.intention[0]!.toUpperCase() + session.intention.slice(1);
  const length =
    session.active_seconds < 60
      ? `${session.active_seconds}s`
      : `${Math.floor(session.active_seconds / 60)} min`;
  const recap = recapStatus(session);
  const state = session.connection
    ? `${session.status === 'interrupted' ? 'Interrupted' : 'Completed'} · ${recap === 'ready' ? 'Recap ready' : recap === 'pending' ? 'Preparing recap' : session.save_transcript ? 'Transcript on' : 'Transcript off'}`
    : session.recap
      ? 'Sample recap'
      : 'Preview · No recap';
  return (
    <Card
      label={
        session.recap
          ? `Read ${agentName} recap`
          : session.connection
            ? `Open ${agentName} session`
            : `Open ${agentName} preview entry`
      }
      onPress={onPress}
    >
      <Chip label={`${intention} · ${length}`} />
      <AppText kind="heading">{agentName}</AppText>
      <AppText>{session.focus}</AppText>
      {historicalPurpose && (
        <AppText kind="caption" muted>
          Purpose at the time · {historicalPurpose}
        </AppText>
      )}
      <AppText kind="caption" muted>
        {date} · {state}
      </AppText>
    </Card>
  );
}
