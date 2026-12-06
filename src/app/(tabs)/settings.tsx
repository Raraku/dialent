import { router, useFocusEffect } from 'expo-router';
import { Alert, AppState, Linking, Platform, Switch } from 'react-native';
import { useCallback, useState } from 'react';
import { usePreview } from '@/preview/store';
import { getEndpointIdentity } from '@/services/inference/configured-provider';
import { readServices } from '@/services/managed/preferences';
import { recognitionPermissions } from '@/services/voice/readiness';
import { configuredVoice } from '@/services/voice/configured';
import { AppText, Notice, Screen } from '@/ui/primitives';
import { Group, ListRow } from '@/ui/repartee';
import { useTheme } from '@/ui/theme';
export default function SettingsScreen() {
  const store = usePreview();
  const { colors } = useTheme();
  const [error, setError] = useState('');
  const [model, setModel] = useState('Not connected');
  const [speech, setSpeech] = useState({
    recognition: 'Apple · on-device',
    voice: 'Apple · on-device',
  });
  const [permissions, setPermissions] = useState('Not checked');
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const read = async () => {
        const [connection, voice, sources] = await Promise.all([
          store.localStorage ? getEndpointIdentity() : null,
          configuredVoice?.capabilities().catch(() => null) ?? null,
          store.localStorage ? readServices().catch(() => null) : null,
        ]);
        if (!active) return;
        setModel(connection?.ok && connection.value ? connection.value.modelId : 'Not connected');
        if (sources)
          setSpeech({
            recognition:
              sources.recognition === 'apple'
                ? 'Apple · on-device'
                : sources.recognition === 'managed'
                  ? 'Dialent · Soniox'
                  : 'Soniox',
            voice:
              sources.synthesis === 'apple'
                ? 'Apple · on-device'
                : sources.synthesis === 'managed'
                  ? 'Dialent · ElevenLabs'
                  : 'ElevenLabs',
          });
        setPermissions(
          voice && recognitionPermissions(voice).every((permission) => permission === 'granted')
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
          value={speech.recognition}
          onPress={() => router.push('/settings/recognition')}
        />
        <ListRow
          icon="volume-high-outline"
          label="Voice"
          value={speech.voice}
          onPress={() => router.push('/settings/voice')}
        />
        <ListRow
          icon="sparkles-outline"
          label="AI connection"
          value={model}
          onPress={() => router.push('/connection')}
        />
        {store.localStorage && (
          <ListRow
            icon="wallet-outline"
            label="Credits & providers"
            onPress={() => router.push('/settings/services')}
          />
        )}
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
              Alert.alert('Open Dialent in iOS Settings to manage permissions.'),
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
        Dialent 0.1 · No account. Your library stays on this phone.
      </AppText>
      {Boolean(error) && <Notice title="Could not save preference">{error}</Notice>}
    </Screen>
  );
}
