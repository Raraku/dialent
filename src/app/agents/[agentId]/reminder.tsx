import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AppState, Linking } from 'react-native';
import { formatRevisitDate, revisitDue, type RevisitSchedule } from '@/domain/revisit';
import { usePreview } from '@/preview/store';
import {
  refreshReminderNotifications,
  reminderPermission,
  requestReminderPermission,
} from '@/services/reminders/notifications';
import type { ReminderPermission } from '@/services/reminders/scheduler';
import { ToggleRow } from '@/ui/controls';
import { AppText, Button, Card, ErrorState, Field, Screen, Stack } from '@/ui/primitives';

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const formFor = (schedule: RevisitSchedule | undefined) => ({
  cadenceDays: String(schedule?.cadenceDays ?? 7),
  localTime: schedule?.localTime ?? '18:00',
  timeZone: schedule?.timeZone ?? deviceZone(),
  notify: schedule?.notify ?? false,
  revision: schedule?.revision ?? 0,
});

export default function RevisitScheduleScreen() {
  const { agentId } = useLocalSearchParams<{ agentId: string }>();
  const store = usePreview();
  const agent = store.agents.find(({ id }) => id === agentId);
  const schedule = agent ? store.revisitSchedules[agent.id] : undefined;
  const [form, setForm] = useState<ReturnType<typeof formFor> | null>(null);
  const [permission, setPermission] = useState<ReminderPermission | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState(Date.now);
  const savingRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const readPermission = () => {
        setNow(Date.now());
        void reminderPermission().then((value) => {
          if (active) setPermission(value);
        });
      };
      readPermission();
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') readPermission();
      });
      const clock = setInterval(() => setNow(Date.now()), 60_000);
      return () => {
        active = false;
        listener.remove();
        clearInterval(clock);
      };
    }, [setPermission]),
  );

  if (!agent || agent.archived || !store.localStorage)
    return (
      <Screen>
        <ErrorState
          title="Schedule unavailable"
          detail="Open an active agent on iOS to set a revisit schedule."
          onRetry={() => router.replace('/')}
        />
      </Screen>
    );

  const due = revisitDue(agent, schedule);
  const isDue = due !== null && due <= now;
  const id = agent.id;

  async function apply(enabled: boolean) {
    const draft = enabled ? form : formFor(schedule);
    if (savingRef.current || !draft) return;
    savingRef.current = true;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const result = store.saveRevisitSchedule(
        id,
        {
          enabled,
          cadenceDays: Number(draft.cadenceDays),
          localTime: draft.localTime.trim(),
          timeZone: draft.timeZone.trim(),
          notify: draft.notify,
        },
        draft.revision,
      );
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setForm(null);
      if (enabled && draft.notify && !schedule?.notify)
        setPermission(await requestReminderPermission());
      const synced = await refreshReminderNotifications();
      setNotice(enabled ? 'Revisit schedule saved.' : 'Revisit schedule turned off.');
      if (!synced)
        setError('The device notification could not be updated. Reopen Repartee to try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function snooze(revision: number) {
    const result = store.snoozeRevisit(id, revision);
    setError(result.ok ? '' : result.error.message);
    if (!result.ok) return;
    setNotice('Revisit moved to tomorrow.');
    if (!(await refreshReminderNotifications()))
      setError('The device notification could not be updated. Reopen Repartee to try again.');
  }

  return (
    <Screen>
      <Stack>
        <AppText kind="title">{agent.brief.name}</AppText>
        <AppText muted>
          Choose when this agent appears in Revisits. A device notification is optional.
        </AppText>
      </Stack>
      <Card>
        <AppText kind="heading">
          {isDue ? 'Revisit due' : schedule?.enabled ? 'Next revisit' : 'Schedule off'}
        </AppText>
        {due !== null && schedule && (
          <AppText>
            {formatRevisitDate(due, schedule.timeZone)} · {schedule.timeZone}
          </AppText>
        )}
        {schedule?.enabled && (
          <AppText kind="caption" muted>
            {schedule.notify ? 'Device notification requested' : 'In-app schedule only'}
          </AppText>
        )}
        {isDue && schedule && !form && (
          <Button
            label="Snooze until tomorrow"
            variant="secondary"
            disabled={saving}
            onPress={() => void snooze(schedule.revision)}
          />
        )}
        {schedule?.notify && (permission === 'denied' || permission === 'unavailable') && (
          <AppText muted>
            Device notifications are unavailable. Your due date still appears inside Repartee.
          </AppText>
        )}
        {schedule?.notify && permission === 'denied' && (
          <Button
            label="Open iOS Settings"
            variant="secondary"
            onPress={() =>
              void Linking.openSettings().catch(() =>
                setError('Open iOS Settings to change notification permission.'),
              )
            }
          />
        )}
        {schedule?.notify && permission === 'ask' && (
          <Button
            label="Allow notifications"
            variant="secondary"
            disabled={saving}
            onPress={() =>
              void requestReminderPermission().then((value) => {
                setPermission(value);
                return refreshReminderNotifications();
              })
            }
          />
        )}
        {!form && (
          <Button
            label={schedule?.enabled ? 'Edit schedule' : 'Set revisit schedule'}
            disabled={saving}
            onPress={() => {
              setError('');
              setNotice('');
              setForm(formFor(schedule));
            }}
          />
        )}
        {schedule?.enabled && !form && (
          <Button
            label="Turn off schedule"
            variant="secondary"
            disabled={saving}
            onPress={() => void apply(false)}
          />
        )}
      </Card>
      {form && (
        <Card>
          <Field
            label="Days between revisits"
            keyboardType="number-pad"
            maxLength={2}
            value={form.cadenceDays}
            onChangeText={(cadenceDays) => setForm({ ...form, cadenceDays })}
          />
          <Field
            label="Local time"
            hint="Use 24-hour time, for example 18:00."
            maxLength={5}
            value={form.localTime}
            onChangeText={(localTime) => setForm({ ...form, localTime })}
          />
          <Field
            label="Time zone"
            hint="For example Europe/London or Africa/Lagos."
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={100}
            value={form.timeZone}
            onChangeText={(timeZone) => setForm({ ...form, timeZone })}
          />
          <Button
            label="Use current device time zone"
            variant="secondary"
            onPress={() => setForm({ ...form, timeZone: deviceZone() })}
          />
          <ToggleRow
            label="Send a device notification"
            value={form.notify}
            onChange={(notify) => setForm({ ...form, notify })}
            detail="The alert uses generic text so your topic stays private."
          />
          <Button label="Save schedule" busy={saving} onPress={() => void apply(true)} />
          <Button
            label="Cancel"
            variant="secondary"
            disabled={saving}
            onPress={() => setForm(null)}
          />
        </Card>
      )}
      {Boolean(notice) && <AppText accessibilityLiveRegion="polite">{notice}</AppText>}
      {Boolean(error) && <AppText accessibilityRole="alert">{error}</AppText>}
    </Screen>
  );
}
