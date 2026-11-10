import { useCallback, useState, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState, Linking, View } from 'react-native';
import { createVoiceLab } from '@/experiments/voice/lab';
import { EndpointPanel } from '@/features/connection/endpoint-panel';
import { practiceIsOpen } from '@/features/agents/use-draft-dictation';
import { usePreview } from '@/preview/store';
import type { VoiceBridge } from '@/services/voice/contracts';
import { voiceBridge } from '@/services/voice/native';
import { Action, Icon, Paper, Pill, editorialStyles as layout } from '@/ui/editorial';
import { AppText, Notice, Screen, Stack } from '@/ui/primitives';
import { useTheme } from '@/ui/theme';
import { voiceTokenLimit } from '@/services/inference/openai-compatible';
import {
  getConfiguredProvider,
  type EndpointIdentity,
} from '@/services/inference/configured-provider';
import { nativeFetch } from '@/services/inference/native-fetch';
import { SafeAreaView } from 'react-native-safe-area-context';

const labels = {
  idle: 'Ready',
  authorizing: 'Checking permissions',
  starting: 'Starting audio',
  listening: 'Listening',
  finishing: 'Finishing your turn',
  responding: 'Preparing a reply',
  speaking: 'Playing reply',
  stopping: 'Stopping audio',
};

export default function VoiceLabScreen() {
  if (!__DEV__ || !voiceBridge)
    return (
      <Screen>
        <AppText kind="title">Voice lab</AppText>
        <Notice title="Native development build needed">
          Open this test in the latest Repartee development build for iPhone.
        </Notice>
      </Screen>
    );
  return <VoiceLab bridge={voiceBridge} />;
}

function VoiceLab({ bridge }: { bridge: VoiceBridge }) {
  const { getSnapshot } = usePreview();
  const [lab] = useState(() =>
    createVoiceLab(
      bridge,
      undefined,
      () => AppState.currentState === 'active' && !practiceIsOpen(getSnapshot()),
    ),
  );
  const [connection, setConnection] = useState<EndpointIdentity | null>(null);
  const [testing, setTesting] = useState(false);
  const { colors } = useTheme();
  const { capabilities, phase, caption, reply, notice, error } = useSyncExternalStore(
    lab.subscribe,
    lab.getSnapshot,
    lab.getSnapshot,
  );
  useFocusEffect(
    useCallback(() => {
      const disconnect = lab.connect();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') void lab.refresh();
        else void lab.stop();
      });
      return () => {
        subscription.remove();
        disconnect();
      };
    }, [lab]),
  );

  const ready = phase === 'idle' && !testing;
  const canStop = phase !== 'idle' && phase !== 'authorizing' && phase !== 'stopping';
  const permissionsGranted =
    capabilities?.microphonePermission === 'granted' && capabilities.speechPermission === 'granted';
  const permissionDenied =
    capabilities?.microphonePermission === 'denied' ||
    capabilities?.speechPermission === 'denied' ||
    capabilities?.speechPermission === 'restricted';
  const canListen = Boolean(
    permissionsGranted && capabilities?.localRecognition && capabilities.recognizerAvailable,
  );

  return (
    <Screen
      contentStyle={{ gap: 16 }}
      footer={
        canStop ? (
          <SafeAreaView
            edges={['bottom']}
            style={{ backgroundColor: colors.canvas, paddingHorizontal: 20, paddingTop: 8 }}
          >
            <Stack style={{ gap: 8, paddingBottom: 8 }}>
              {phase === 'listening' && (
                <Action label="Finish speaking" icon="check" onPress={() => void lab.finish()} />
              )}
              <Action
                label={phase === 'speaking' ? 'Interrupt playback' : 'Stop voice test'}
                icon="stop"
                variant="danger"
                onPress={() => void lab.stop()}
              />
            </Stack>
          </SafeAreaView>
        ) : null
      }
    >
      <Stack style={{ gap: 6 }}>
        <Pill label="Development only" dot />
        <AppText kind="title">Try a spoken turn.</AppText>
        <AppText muted>
          Play a sample reply, try local recognition, or test your own AI endpoint.
        </AppText>
      </Stack>
      <Paper>
        <View style={layout.spread}>
          <AppText kind="subheading">Audio status</AppText>
          <Pill
            label={labels[phase]}
            center
            tone={phase === 'listening' || phase === 'speaking' ? 'green' : 'neutral'}
          />
        </View>
        {Boolean(notice) && <AppText accessibilityLiveRegion="polite">{notice}</AppText>}
        {Boolean(error) && <AppText accessibilityRole="alert">{error}</AppText>}
        <Action
          label="Play sample reply"
          icon="volume-high"
          disabled={!ready || !capabilities?.playbackAvailable}
          onPress={() => void lab.playSample()}
        />
      </Paper>
      {caption && (
        <Paper tone="soft">
          <AppText kind="eyebrow" muted>
            {caption.final ? 'Recognized words' : 'Partial caption'}
          </AppText>
          <AppText>{caption.text}</AppText>
        </Paper>
      )}
      {reply && (
        <Paper>
          <AppText kind="eyebrow" muted>
            {reply.source === 'endpoint' ? 'Endpoint reply' : 'Sample reply'}
          </AppText>
          <AppText kind="quote">{reply.text}</AppText>
          <AppText kind="caption" muted>
            {reply.playback === 'finished'
              ? 'Playback completed.'
              : reply.playback === 'stopped'
                ? 'Playback stopped before completion.'
                : reply.offset > 0
                  ? 'Playback in progress.'
                  : 'Waiting for audio.'}
          </AppText>
        </Paper>
      )}
      <Paper>
        <View style={layout.inline}>
          <Icon name="microphone-outline" />
          <AppText kind="subheading">On-device recognition</AppText>
        </View>
        {!capabilities ? (
          <AppText muted>Checking the device’s speech capabilities…</AppText>
        ) : (
          <>
            <AppText kind="caption" muted>
              {capabilities.simulator ? 'Simulator' : 'iPhone'} · {capabilities.locale} ·{' '}
              {capabilities.localRecognition
                ? 'Local recognition supported'
                : 'Local recognition unavailable'}
            </AppText>
            <AppText kind="caption" muted>
              Microphone: {capabilities.microphonePermission} · Speech recognition:{' '}
              {capabilities.speechPermission}
            </AppText>
            {permissionDenied ? (
              <Action
                label="Open iPhone Settings"
                variant="soft"
                disabled={!ready}
                onPress={() => {
                  void Linking.openSettings();
                }}
              />
            ) : permissionsGranted ? (
              <Action
                label="Start listening"
                icon="microphone-outline"
                disabled={!ready || !canListen}
                onPress={() => void lab.listen()}
              />
            ) : (
              <Action
                label="Allow voice permissions"
                variant="soft"
                disabled={!ready}
                onPress={() => void lab.authorize()}
              />
            )}
            {permissionsGranted && !canListen && (
              <AppText kind="caption" muted>
                Local English recognition is unavailable right now. Capture stays off.
              </AppText>
            )}
          </>
        )}
        <Action
          label="Check capabilities again"
          variant="soft"
          small
          disabled={!ready}
          onPress={() => void lab.refresh()}
        />
      </Paper>
      <EndpointPanel ready={phase === 'idle'} onConnection={setConnection} onTesting={setTesting} />
      {connection && (
        <Paper tone="soft">
          <AppText kind="subheading">Try a connected voice turn</AppText>
          <AppText kind="caption" muted>
            Model: {connection.modelId}
            {'\n'}Destination: {connection.destination}
          </AppText>
          <AppText>
            Send the final caption from one spoken turn. This uses one request with a{' '}
            {voiceTokenLimit}-token output limit. Your provider may charge for it.
          </AppText>
          <Action
            label="Start one connected voice turn"
            icon="microphone-outline"
            disabled={!ready || !canListen || !capabilities?.playbackAvailable}
            onPress={() =>
              void lab.listen({
                resolveProvider: () => getConfiguredProvider(connection, nativeFetch),
              })
            }
          />
        </Paper>
      )}
      <Notice title="Audio and captions are temporary">
        Audio stays on this device. Only a connected voice turn sends its final caption to the
        endpoint you selected, where the provider handles it under its own policy. The lab clears
        captions when you leave. Use Clear connection to remove saved details.
      </Notice>
    </Screen>
  );
}
