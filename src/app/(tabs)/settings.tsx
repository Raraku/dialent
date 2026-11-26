import { ToggleRow } from '@/ui/controls';
import { router, useFocusEffect } from 'expo-router';
import { Alert, AppState, Linking, Platform } from 'react-native';
import { useCallback, useState } from 'react';
import { usePreview } from '@/preview/store';
import { cancelForeground } from '@/services/foreground';
import { reminderPermission } from '@/services/reminders/notifications';
import { voiceBridge } from '@/services/voice/native';
import { recapJobs } from '@/features/conversations/recap-runtime';
import { releasePracticeRuntime } from '@/features/conversations/practice-runtime';
import { Action } from '@/ui/editorial';
import { AppText, Button, Card, Chip, Notice, PreviewNotice, Screen } from '@/ui/primitives';

export default function SettingsScreen() {
  const store = usePreview();
  const { reset, transcriptDefault, setTranscriptDefault, localStorage } = store;
  const [error, setError] = useState('');
  const [resetError, setResetError] = useState('');
  const [permissions, setPermissions] = useState<{
    microphone: string;
    speech: string;
    alerts: string;
  } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!localStorage) return;
      let active = true;
      const refresh = async () => {
        const [voice, alerts] = await Promise.all([
          voiceBridge?.capabilities().catch(() => null) ?? null,
          reminderPermission(),
        ]);
        const label = (status: string | undefined) =>
          status === 'granted' || status === 'allowed'
            ? 'Allowed'
            : status === 'undetermined' || status === 'ask'
              ? 'Not requested'
              : status === 'denied'
                ? 'Denied'
                : status === 'restricted'
                  ? 'Restricted'
                  : 'Unavailable';
        if (active)
          setPermissions({
            microphone: label(voice?.microphonePermission),
            speech: label(voice?.speechPermission),
            alerts: label(alerts),
          });
      };
      void refresh();
      const foreground = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refresh();
      });
      return () => {
        active = false;
        foreground.remove();
      };
    }, [localStorage]),
  );

  function confirmReset() {
    Alert.alert(
      'Delete all local data?',
      'This removes all agents, drafts, notes, sessions, recaps, transcripts, memory, revisit schedules, preferences, AI request history, and saved provider settings and keys from this iPhone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete all data',
          style: 'destructive',
          onPress: () => {
            const active = store.getSnapshot().activeSession;
            const result = reset();
            if (!result.ok) {
              setResetError(result.error.message);
              return;
            }
            void cancelForeground();
            if (active) void releasePracticeRuntime(active.id);
            recapJobs(store).purge();
          },
        },
      ],
    );
  }
  return (
    <Screen>
      {!localStorage && <PreviewNotice />}
      <AppText kind="title">On your terms.</AppText>
      <Card>
        <AppText kind="heading">Your data</AppText>
        <AppText muted>
          See what stays on your iPhone and what you share with your AI provider.
        </AppText>
        <Button
          label="Privacy and data"
          variant="secondary"
          onPress={() => router.push('/privacy')}
        />
      </Card>
      {__DEV__ && Platform.OS === 'ios' && (
        <Card>
          <Chip label="Development" />
          <AppText kind="heading">Voice lab</AppText>
          <AppText muted>Try native playback and a short turn with on-device recognition.</AppText>
          <Button label="Open voice lab" onPress={() => router.push('/voice-lab')} />
        </Card>
      )}
      <Card>
        <Chip label="One AI connection" />
        <AppText kind="heading">OpenAI endpoint</AppText>
        <AppText muted>
          {localStorage
            ? 'Manage your AI endpoint and optional web tools for practice.'
            : 'Set up your endpoint and model in the iPhone app.'}
        </AppText>
        {localStorage && (
          <>
            <AppText muted>
              Your configured provider receives text when you request AI help. Its retention
              settings apply to text already sent.
            </AppText>
            <Button label="Manage AI connection" onPress={() => router.push('/connection')} />
          </>
        )}
      </Card>
      {localStorage && (
        <>
          <Card>
            <AppText kind="heading">AI usage and diagnostics</AppText>
            <AppText muted>
              See reported token counts, recent request status, and response times.
            </AppText>
            <Button
              label="View AI usage"
              variant="secondary"
              onPress={() => router.push('/diagnostics')}
            />
          </Card>
          <Card>
            <AppText kind="heading">Device permissions</AppText>
            {permissions ? (
              <>
                <AppText>Microphone · {permissions.microphone}</AppText>
                <AppText>Speech recognition · {permissions.speech}</AppText>
                <AppText>Notifications · {permissions.alerts}</AppText>
              </>
            ) : (
              <AppText muted>Checking permissions…</AppText>
            )}
            <Button
              label="Open iOS Settings"
              variant="secondary"
              onPress={() =>
                void Linking.openSettings().catch(() =>
                  Alert.alert('Open Repartee in iOS Settings to manage permissions.'),
                )
              }
            />
          </Card>
          <Card>
            <AppText kind="heading">Local data</AppText>
            <AppText muted>
              Delete one transcript or session from its recap screen, or delete an agent from its
              detail screen.
            </AppText>
            <Action label="Delete all local data" variant="danger" onPress={confirmReset} />
            {Boolean(resetError) && <Notice title="Could not start reset">{resetError}</Notice>}
          </Card>
        </>
      )}
      <Card>
        <AppText kind="heading">Keep what is useful</AppText>
        <ToggleRow
          label="Save full transcripts by default"
          value={transcriptDefault}
          onChange={(value) => {
            const result = setTranscriptDefault(value);
            setError(result.ok ? '' : result.error.message);
          }}
          detail="Applies to new setup drafts and practice sessions. Each keeps its starting choice."
        />
        <AppText muted>
          {localStorage
            ? 'Agents, drafts, notes, and practice history are saved on this device. Setup transcripts clear when their draft ends. Practice transcripts stay until you delete them.'
            : 'The app will save agents, notes, recaps, and compact memory on this device. Full transcripts will be optional.'}
        </AppText>
        {Boolean(error) && <Notice title="Could not update preference">{error}</Notice>}
      </Card>
      <Card>
        <AppText kind="heading">About Repartee</AppText>
        <Button
          label="Open-source licenses"
          variant="secondary"
          onPress={() => router.push('/licenses')}
        />
      </Card>
      {!localStorage && (
        <Card>
          <AppText kind="heading">Preview controls</AppText>
          <Button
            label="Reset sample data"
            variant="secondary"
            onPress={() => {
              reset();
              router.replace('/');
            }}
          />
        </Card>
      )}
    </Screen>
  );
}
