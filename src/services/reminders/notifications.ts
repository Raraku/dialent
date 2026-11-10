import type { ReminderPermission } from './scheduler';
import type { AgentId } from '@/domain/contracts';
import type { PreviewStore } from '@/preview/model';

export async function reminderPermission(): Promise<ReminderPermission> {
  return 'unavailable';
}

export const requestReminderPermission = reminderPermission;
export const refreshReminderNotifications = async () => true;
export const clearReminderNotifications = async () => true;

export function bindReminderNotifications(
  _store: Pick<PreviewStore, 'getSnapshot' | 'subscribe' | 'localStorage'>,
  _openAgent: (id: AgentId | null) => void,
) {
  return () => {};
}
