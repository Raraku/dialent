import { requireOptionalNativeModule } from 'expo';
import type { NotificationPermissionsStatus, NotificationResponse } from 'expo-notifications';
import { AppState } from 'react-native';
import type { AgentId } from '@/domain/contracts';
import type { PreviewStore } from '@/preview/model';
import {
  createReminderScheduler,
  reminderAgent,
  reminderPrefix,
  type ReminderPermission,
} from './scheduler';

let refresh: (() => Promise<boolean>) | undefined;
let pendingSync = Promise.resolve(true);
const notifications: typeof import('./local-notifications') | null = requireOptionalNativeModule(
  'ExpoNotificationPermissionsModule',
)
  ? // Older development builds can still use the in-app schedule.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('./local-notifications')
  : null;

function permission(settings: NotificationPermissionsStatus): ReminderPermission {
  return settings.granted ||
    (notifications && settings.ios?.status === notifications.IosAuthorizationStatus.PROVISIONAL)
    ? 'allowed'
    : settings.canAskAgain
      ? 'ask'
      : 'denied';
}

export async function reminderPermission(): Promise<ReminderPermission> {
  if (!notifications) return 'unavailable';
  try {
    return permission(await notifications.getPermissionsAsync());
  } catch {
    return 'unavailable';
  }
}

export async function requestReminderPermission(): Promise<ReminderPermission> {
  const current = await reminderPermission();
  if (!notifications || current !== 'ask' || AppState.currentState !== 'active') return current;
  try {
    return permission(
      await notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: false, allowSound: false },
      }),
    );
  } catch {
    return 'unavailable';
  }
}

export const refreshReminderNotifications = async () => (await refresh?.()) ?? true;

export async function clearReminderNotifications() {
  const native = notifications;
  if (!native) return true;
  try {
    await pendingSync;
    const [pending, presented] = await Promise.all([
      native.getAllScheduledNotificationsAsync(),
      native.getPresentedNotificationsAsync(),
    ]);
    await Promise.all([
      ...pending
        .filter(({ identifier }) => identifier.startsWith(reminderPrefix))
        .map(({ identifier }) => native.cancelScheduledNotificationAsync(identifier)),
      ...presented
        .filter(({ request }) => request.identifier.startsWith(reminderPrefix))
        .map(({ request }) => native.dismissNotificationAsync(request.identifier)),
    ]);
    if (
      native
        .getLastNotificationResponse()
        ?.notification.request.identifier.startsWith(reminderPrefix)
    )
      native.clearLastNotificationResponse();
    return true;
  } catch {
    return false;
  }
}

export function bindReminderNotifications(
  store: Pick<PreviewStore, 'getSnapshot' | 'subscribe' | 'localStorage'>,
  openAgent: (id: AgentId | null) => void,
) {
  const native = notifications;
  if (!store.localStorage || !native) return () => {};
  let mounted = true;
  let previous = store.getSnapshot();
  const schedule = createReminderScheduler(
    {
      permission: reminderPermission,
      pending: async () =>
        (await native.getAllScheduledNotificationsAsync()).map(({ identifier }) => identifier),
      presented: async () =>
        (await native.getPresentedNotificationsAsync()).map(({ request }) => request.identifier),
      schedule: ({ id, date }) =>
        native.scheduleNotificationAsync({
          identifier: id,
          content: { title: 'Repartee', body: 'A conversation is ready to revisit.' },
          trigger: { type: native.SchedulableTriggerInputTypes.DATE, date },
        }),
      cancel: native.cancelScheduledNotificationAsync,
      dismiss: native.dismissNotificationAsync,
    },
    store.getSnapshot,
    () => mounted,
  );
  const reconcile = () => (pendingSync = schedule());
  refresh = reconcile;
  const unsubscribe = store.subscribe(() => {
    const next = store.getSnapshot();
    if (previous.agents !== next.agents || previous.revisitSchedules !== next.revisitSchedules)
      void reconcile();
    previous = next;
  });
  const foreground = AppState.addEventListener('change', (state) => {
    if (state === 'active') void reconcile();
  });
  native.setNotificationHandler({
    handleNotification: async ({ request }) => {
      const show = Boolean(reminderAgent(store.getSnapshot(), request.identifier));
      return {
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    },
  });
  const respond = (response: NotificationResponse | null) => {
    const id = response?.notification.request.identifier;
    if (!id?.startsWith(reminderPrefix)) return;
    native.clearLastNotificationResponse();
    if (response?.actionIdentifier === native.DEFAULT_ACTION_IDENTIFIER)
      openAgent(reminderAgent(store.getSnapshot(), id));
  };
  const responses = native.addNotificationResponseReceivedListener(respond);
  respond(native.getLastNotificationResponse());
  void reconcile();
  return () => {
    mounted = false;
    if (refresh === reconcile) refresh = undefined;
    unsubscribe();
    foreground.remove();
    responses.remove();
    native.setNotificationHandler(null);
  };
}
