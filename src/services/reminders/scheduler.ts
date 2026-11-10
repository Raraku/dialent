import type { AgentId } from '@/domain/contracts';
import { revisitDue } from '@/domain/revisit';
import type { PreviewSnapshot } from '@/preview/model';

export const reminderPrefix = 'repartee-revisit:';
export type ReminderPermission = 'allowed' | 'ask' | 'denied' | 'unavailable';
type RevisitState = Pick<PreviewSnapshot, 'agents' | 'revisitSchedules'>;
export type ReminderOccurrence = { id: string; agentId: AgentId; date: number };

function occurrences({ agents, revisitSchedules }: RevisitState) {
  return agents.flatMap((agent): ReminderOccurrence[] => {
    const schedule = revisitSchedules[agent.id];
    const date = revisitDue(agent, schedule);
    if (date === null || !schedule?.notify) return [];
    return [
      {
        id: `${reminderPrefix}${agent.id}:${schedule.revision}:${date}`,
        agentId: agent.id,
        date,
      },
    ];
  });
}

export function reminderAgent(state: RevisitState, notificationId: string): AgentId | null {
  return occurrences(state).find(({ id }) => id === notificationId)?.agentId ?? null;
}

type ReminderPort = {
  permission(): Promise<ReminderPermission>;
  pending(): Promise<string[]>;
  presented(): Promise<string[]>;
  schedule(occurrence: ReminderOccurrence): Promise<unknown>;
  cancel(id: string): Promise<void>;
  dismiss(id: string): Promise<void>;
};

export function createReminderScheduler(
  port: ReminderPort,
  snapshot: () => RevisitState,
  canRun: () => boolean,
  now = Date.now,
) {
  let tail = Promise.resolve(true);
  async function reconcile() {
    if (!canRun()) return true;
    try {
      const [permission, pending, presented] = await Promise.all([
        port.permission(),
        port.pending(),
        port.presented(),
      ]);
      if (!canRun()) return true;
      const state = snapshot();
      const desired = permission === 'allowed' ? occurrences(state) : [];
      const validIds = new Set(desired.map(({ id }) => id));
      await Promise.all([
        ...pending
          .filter((id) => id.startsWith(reminderPrefix) && !validIds.has(id))
          .map(port.cancel),
        ...presented
          .filter((id) => id.startsWith(reminderPrefix) && !validIds.has(id))
          .map(port.dismiss),
      ]);
      for (const occurrence of desired) {
        const current = snapshot();
        if (
          !canRun() ||
          current.agents !== state.agents ||
          current.revisitSchedules !== state.revisitSchedules
        )
          break;
        if (
          occurrence.date > now() + 1000 &&
          !pending.includes(occurrence.id) &&
          !presented.includes(occurrence.id)
        )
          await port.schedule(occurrence);
      }
      return true;
    } catch {
      return false;
    }
  }
  return () => {
    tail = tail.then(reconcile);
    return tail;
  };
}
