import type { RecapStatus, Session } from './contracts';

export function recapStatus(session: Session): RecapStatus {
  if (session.recap) return 'ready';
  if (session.recap_status) return session.recap_status;
  if (!session.finalized_user_turn_count) return 'not_applicable';
  return session.save_transcript ? 'failed_retryable' : 'unavailable_source_lost';
}
