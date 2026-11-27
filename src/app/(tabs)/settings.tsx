import { router, useFocusEffect } from 'expo-router';
import { Alert, AppState, Linking, Platform, Switch } from 'react-native';
import { useCallback, useState } from 'react';
import { usePreview } from '@/preview/store';
import { savedConnection } from '@/services/inference/connection-keychain';
import { voiceBridge } from '@/services/voice/native';
import { AppText, Notice, Screen } from '@/ui/primitives';
import { Group, ListRow } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';
export default function SettingsScreen() {
  const store = usePreview();
  const { colors } = useTheme();
  const [error, setError] = useState('');
  const [model, setModel] = useState('Not connected');
  const [permissions, setPermissions] = useState('Not checked');
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const read = async () => {
        const [connection, voice] = await Promise.all([
          store.localStorage ? savedConnection.load() : null,
          voiceBridge?.capabilities().catch(() => null) ?? null,
        ]);
        if (!active) return;
        setModel(
          connection?.ok && connection.value ? connection.value.settings.modelId : 'Not connected',
        );
        setPermissions(
          voice?.microphonePermission === 'granted' && voice.speechPermission === 'granted'
            ? 'Allowed'
            : voice
              ? 'Review access'
              : Platform.OS === 'web'
                ? 'iPhone only'
                : 'Unavailable',
        );
      };
      void read();
      const foreground = AppState.addEventListener('change', (state) => {
        if (state === 'active') void read();
      });
      return () => {
        active = false;
        foreground.remove();
      };
    }, [store.localStorage]),
  );
  return (
    <Screen>
      <AppText kind="title">Settings</AppText>
      <Group>
        <ListRow
          icon="mic-outline"
          label="Recognition"
          value="Apple · on-device"
          onPress={() => router.push('/settings/recognition')}
        />
        <ListRow
          icon="volume-high-outline"
          label="Voice"
          value="Voice & speaking speed"
          onPress={() => router.push('/settings/voice')}
        />
        <ListRow
          icon="sparkles-outline"
          label="AI connection"
          value={model}
          onPress={() => router.push('/connection')}
        />
        <ListRow
          icon="bar-chart-outline"
          label="Usage"
          onPress={() => router.push('/diagnostics')}
        />
        <ListRow icon="reader-outline" label="Save full transcripts">
          <Switch
            accessibilityLabel="Save full transcripts"
            value={store.transcriptDefault}
            trackColor={{ false: colors.tag, true: colors.accent }}
            onValueChange={(value) => {
              const result = store.setTranscriptDefault(value);
              setError(result.ok ? '' : result.error.message);
            }}
          />
        </ListRow>
        <ListRow
          icon="mic-outline"
          label="Microphone & speech"
          value={permissions}
          onPress={() =>
            void Linking.openSettings().catch(() =>
              Alert.alert('Open Repartee in iOS Settings to manage permissions.'),
            )
          }
          last
        />
      </Group>
      <Group>
        <ListRow
          icon="shield-checkmark-outline"
          label="Privacy & data"
          onPress={() => router.push('/privacy')}
        />
        <ListRow
          icon="archive-outline"
          label="Archived agents"
          value={String(store.agents.filter((item) => item.archived).length)}
          onPress={() => router.push('/archived')}
        />
        {__DEV__ && Platform.OS === 'ios' && (
          <ListRow
            icon="pulse-outline"
            label="Voice lab"
            value="Dev"
            onPress={() => router.push('/voice-lab')}
          />
        )}
        <ListRow
          icon="document-text-outline"
          label="Open-source licenses"
          onPress={() => router.push('/licenses')}
          last
        />
      </Group>
      <AppText kind="caption" muted>
        Repartee 0.1 · No account. Your library stays on this phone.
      </AppText>
      {Boolean(error) && <Notice title="Could not save preference">{error}</Notice>}
    </Screen>
  );
}
