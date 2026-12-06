import { useFocusEffect } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { PreviewStore } from '@/preview/model';
import { createDraftDictation } from '@/services/voice/draft-dictation';
import { configuredVoice } from '@/services/voice/configured';

export function practiceIsOpen({ activeSession }: ReturnType<PreviewStore['getSnapshot']>) {
  return Boolean(activeSession && ['created', 'active', 'paused'].includes(activeSession.status));
}

export function useDraftDictation(
  enabled: boolean,
  getSnapshot: PreviewStore['getSnapshot'],
  bridge = configuredVoice,
) {
  const [controller] = useState(() =>
    createDraftDictation(
      enabled ? bridge : null,
      () => AppState.currentState === 'active' && !practiceIsOpen(getSnapshot()),
    ),
  );
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      const disconnect = controller.connect();
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') void controller.refresh();
        else void controller.cancel('Speech paused. Tap Speak when you’re ready.');
      });
      return () => {
        listener.remove();
        disconnect();
      };
    }, [controller, enabled]),
  );

  return { ...controller, state };
}
