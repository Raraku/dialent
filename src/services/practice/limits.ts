import type { Session } from '@/domain/contracts';

const minute = 60_000;
export const practiceActiveLimit = 20 * 60;
export const practiceLifetimeLimit = 30 * minute;
export const practicePauseLimit = 5 * minute;

export function practiceLimitReached(session: Session, activeSeconds: number, now: number) {
  if (session.paused_at && now - Date.parse(session.paused_at) >= practicePauseLimit)
    return 'paused';
  if (now - Date.parse(session.started_at) >= practiceLifetimeLimit)
    return session.status === 'paused' ? 'paused' : 'lifetime';
  if (activeSeconds >= practiceActiveLimit) return 'active';
  return null;
}
