import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { PracticeConnection } from '@/domain/contracts';
import { getEndpointIdentity } from '@/services/inference/configured-provider';
import type { VoiceCapabilities } from '@/services/voice/contracts';
import { configuredVoice } from '@/services/voice/configured';
import { voiceReadiness } from '@/services/voice/readiness';

async function read() {
  const [connection, voice] = await Promise.all([
    getEndpointIdentity(),
    configuredVoice?.capabilities().catch(() => null) ?? null,
  ]);
  return { connection, voice };
}

export function usePracticeSetup(enabled: boolean) {
  const [endpoint, setEndpoint] = useState<PracticeConnection | null>();
  const [voice, setVoice] = useState<VoiceCapabilities | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const operation = useRef<{ kind: 'permission' | 'start' } | null>(null);
  const reading = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++reading.current;
    const result = await read();
    if (!active.current || version !== reading.current || AppState.currentState !== 'active')
      return;
    setEndpoint(result.connection.ok ? result.connection.value : null);
    setVoice(result.voice);
    setError(result.connection.ok ? '' : result.connection.error.message);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      active.current = true;
      void refresh();
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active' && !operation.current) void refresh();
        if (state !== 'active') {
          reading.current++;
          if (operation.current?.kind === 'start') {
            operation.current = null;
            setBusy(false);
          }
        }
      });
      return () => {
        active.current = false;
        reading.current++;
        operation.current = null;
        setBusy(false);
        listener.remove();
      };
    }, [enabled, refresh]),
  );

  async function authorize() {
    if (
      !configuredVoice ||
      operation.current ||
      !active.current ||
      AppState.currentState !== 'active'
    )
      return;
    const token = { kind: 'permission' } as const;
    reading.current++;
    operation.current = token;
    setBusy(true);
    try {
      const result = await configuredVoice.requestPermissions();
      if (operation.current === token) setVoice(result);
    } catch {
      if (operation.current === token)
        setError('Could not check voice permissions. Check iOS Settings and try again.');
    } finally {
      if (operation.current === token) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  async function start(begin: (connection: PracticeConnection) => void) {
    if (!endpoint || operation.current || !active.current || AppState.currentState !== 'active')
      return;
    const token = { kind: 'start' } as const;
    reading.current++;
    operation.current = token;
    setBusy(true);
    try {
      const result = await read();
      if (operation.current !== token || AppState.currentState !== 'active') return;
      setVoice(result.voice);
      const connection = result.connection;
      setEndpoint(connection.ok ? connection.value : null);
      if (!connection.ok) {
        setError(connection.error.message);
        return;
      }
      if (
        !connection.value ||
        connection.value.destination !== endpoint.destination ||
        connection.value.modelId !== endpoint.modelId
      ) {
        setError('Review the current AI connection before starting.');
        return;
      }
      const reason = voiceReadiness(result.voice);
      if (reason) {
        setError(reason);
        return;
      }
      setError('');
      begin(connection.value);
    } finally {
      if (operation.current === token) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  return { endpoint, voice, error, busy, refresh, authorize, start };
}
