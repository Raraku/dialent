import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AppState, Linking, Pressable, View } from 'react-native';
import { formatRevisitDate, revisitDue } from '@/domain/revisit';
import { usePreview } from '@/preview/store';
import {
  refreshReminderNotifications,
  reminderPermission,
  requestReminderPermission,
} from '@/services/reminders/notifications';
import type { ReminderPermission } from '@/services/reminders/scheduler';
import { ToggleRow } from '@/ui/controls';
import { AppText, Button, Notice, Screen } from '@/ui/primitives';
import { Group, ListRow, MissingRecord, TextLink } from '@/ui/repartee';
import { TimePicker } from '@/ui/time-picker';
import { useTheme } from '@/ui/theme';
const cadences = [
  { value: 3, label: '3 days' },
  { value: 7, label: 'Week' },
  { value: 14, label: '2 weeks' },
  { value: 30, label: 'Month' },
];
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export default function RevisitScheduleScreen() {
  const { agentId } = useLocalSearchParams<{ agentId: string }>();
  const store = usePreview();
  const agent = store.agents.find((item) => item.id === agentId);
  const schedule = agent && store.revisitSchedules[agent.id];
  const { colors } = useTheme();
  const [enabled, setEnabled] = useState(schedule?.enabled ?? false);
  const [cadenceDays, setCadence] = useState(schedule?.cadenceDays ?? 7);
  const [localTime, setLocalTime] = useState(schedule?.localTime ?? '18:00');
  const [notify, setNotify] = useState(schedule?.notify ?? false);
  const [revision, setRevision] = useState(schedule?.revision ?? 0);
  const [permission, setPermission] = useState<ReminderPermission | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const read = () => {
        void reminderPermission().then((value) => {
          if (active) setPermission(value);
        });
      };
      read();
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') read();
      });
      return () => {
        active = false;
        listener.remove();
      };
    }, []),
  );
  if (!agent || agent.archived)
    return (
      <Screen>
        <MissingRecord />
      </Screen>
    );
  const zone = deviceZone();
  const zoneLabel = zone.split('/').at(-1)?.replace(/_/g, ' ') ?? zone;
  const preview = {
    enabled,
    cadenceDays,
    localTime,
    timeZone: zone,
    notify: enabled && notify,
    enabledAt: schedule?.enabledAt ?? new Date().toISOString(),
    snoozedUntil: null,
    revision,
  };
  const due = revisitDue(agent, preview);
  async function save() {
    if (!agent || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = store.saveRevisitSchedule(
        agent.id,
        { enabled, cadenceDays, localTime, timeZone: zone, notify: enabled && notify },
        revision,
      );
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setRevision(store.getSnapshot().revisitSchedules[agent.id]?.revision ?? revision);
      if (store.localStorage && enabled && notify && permission === 'ask')
        setPermission(await requestReminderPermission());
      if (store.localStorage && !(await refreshReminderNotifications())) {
        setError(
          'The schedule was saved, but the device notification could not be updated. Reopen Repartee to try again.',
        );
        return;
      }
      setNotice(enabled ? 'Revisit saved.' : 'Revisit turned off.');
      if (router.canGoBack()) router.back();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  return (
    <Screen>
      <View style={{ gap: 6 }}>
        <AppText kind="caption" muted>
          {agent.brief.name}
        </AppText>
        <AppText kind="title">Revisit</AppText>
      </View>
      <AppText muted>
        Shows as due on your home screen. The clock restarts after each conversation.
      </AppText>
      <ToggleRow
        label="Remind me to revisit"
        value={enabled}
        onChange={setEnabled}
        disabled={saving}
      />
      {enabled && (
        <>
          <AppText kind="caption" muted>
            Every
          </AppText>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="Revisit cadence"
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
          >
            {cadences.map((item) => (
              <Pressable
                key={item.value}
                accessibilityRole="radio"
                accessibilityLabel={item.label}
                accessibilityState={{ checked: cadenceDays === item.value }}
                onPress={() => setCadence(item.value)}
                style={{
                  flexGrow: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: 44,
                  paddingHorizontal: 12,
                  borderRadius: 24,
                  borderWidth: 1,
                  borderColor: colors.outline,
                  backgroundColor: cadenceDays === item.value ? colors.text : colors.surface,
                }}
              >
                <AppText
                  kind="caption"
                  style={{ color: cadenceDays === item.value ? colors.canvas : colors.secondary }}
                >
                  {item.label}
                </AppText>
              </Pressable>
            ))}
          </View>
          {!cadences.some((item) => item.value === cadenceDays) && (
            <AppText kind="caption" muted>
              Current schedule: every {cadenceDays} days. Choose an option above to change it.
            </AppText>
          )}
          <Group>
            <ListRow label="At">
              <TimePicker value={localTime} onChange={setLocalTime} />
            </ListRow>
            <ListRow label="Time zone" value={`${zoneLabel} · this device`} last />
          </Group>
          <ToggleRow
            label="Send a notification"
            value={notify}
            onChange={setNotify}
            disabled={saving}
            detail="It only says “Time to revisit an agent.”"
          />
          {notify && permission === 'denied' && (
            <>
              <AppText muted>
                Notifications are off for Repartee in iOS Settings. The agent will still show as due
                on your home screen.
              </AppText>
              <TextLink
                label="Open iOS Settings"
                onPress={() =>
                  void Linking.openSettings().catch(() =>
                    setError('Open Repartee in iOS Settings to allow notifications.'),
                  )
                }
              />
            </>
          )}
          {notify && !store.localStorage && (
            <AppText kind="caption" muted>
              Notifications require the iPhone app. This preview only changes the in-app schedule.
            </AppText>
          )}
          {notify && permission === 'unavailable' && store.localStorage && (
            <AppText muted>
              Device notifications are unavailable. The agent still shows as due on your home
              screen.
            </AppText>
          )}
          {due !== null && (
            <AppText kind="caption" muted>
              Next revisit: {formatRevisitDate(due, zone)}
            </AppText>
          )}
        </>
      )}
      <View style={{ flexGrow: 1, minHeight: 24 }} />
      <Button label="Save" busy={saving} onPress={() => void save()} />
      {Boolean(notice) && <AppText accessibilityLiveRegion="polite">{notice}</AppText>}
      {Boolean(error) && <Notice title="Could not save revisit">{error}</Notice>}
    </Screen>
  );
}
