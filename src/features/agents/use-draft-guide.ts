import { nativeFetch } from '@/services/inference/native-fetch';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { DraftDetails } from '@/domain/draft-guidance';
import type { DraftSummary, Result } from '@/domain/contracts';
import { usePreview } from '@/preview/store';
import type { TextGenerationPort } from '@/services/ports';
import { foregroundBusyMessage, reserveForeground } from '@/services/foreground';
import { draftTokenLimit, generateDraft } from '@/services/drafting/draft-guide';
import { draftSourceIsCurrent, type DraftRequestSource } from '@/services/drafting/source';
import {
  getConfiguredProvider,
  getEndpointIdentity,
  type EndpointIdentity,
} from '@/services/inference/configured-provider';

export function useDraftRequest(enabled: boolean) {
  const { subscribe, getSnapshot } = usePreview();
  const active = useRef<AbortController | null>(null);
  const [endpoint, setEndpoint] = useState<EndpointIdentity | null>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [needsProvider, setNeedsProvider] = useState(false);

  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setPending(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      let focused = true;
      let reading = 0;
      const refresh = () => {
        const version = ++reading;
        setEndpoint(undefined);
        setNeedsProvider(false);
        void getEndpointIdentity().then((result) => {
          if (!focused || reading !== version || AppState.currentState !== 'active') return;
          setEndpoint(result.ok ? result.value : null);
          setError(result.ok ? '' : result.error.message);
        });
      };
      if (AppState.currentState === 'active') refresh();
      const listener = AppState.addEventListener('change', (state) => {
        if (state === 'active') refresh();
        else {
          reading++;
          cancel();
        }
      });
      return () => {
        focused = false;
        listener.remove();
        cancel();
      };
    }, [cancel, enabled]),
  );

  async function run<T>(
    source: DraftRequestSource,
    send: (provider: TextGenerationPort, signal: AbortSignal) => Promise<Result<T>>,
    apply: (result: T, modelId: string) => void,
  ) {
    if (!endpoint || active.current || AppState.currentState !== 'active') return;
    const changed =
      source.kind === 'agent-path'
        ? 'This agent changed. Reopen it to work from the latest version.'
        : 'This draft changed. Reopen it to work from the latest version.';
    const current = () => draftSourceIsCurrent(getSnapshot(), source);
    if (!current()) {
      setError(changed);
      return;
    }
    const release = reserveForeground(cancel);
    if (!release) {
      setError(foregroundBusyMessage);
      return;
    }
    const controller = new AbortController();
    controller.signal.addEventListener('abort', release, { once: true });
    active.current = controller;
    const detach = subscribe(() => {
      if (active.current !== controller || current()) return;
      cancel();
      setError(changed);
    });
    controller.signal.addEventListener('abort', detach, { once: true });
    setNeedsProvider(false);
    setPending(true);
    setError('');
    try {
      const configured = await getConfiguredProvider(endpoint, nativeFetch, {
        maxTokens: draftTokenLimit,
      });
      if (active.current !== controller) return;
      if (!configured.ok) {
        setError(configured.error.message);
        const updated = await getEndpointIdentity();
        if (active.current === controller) setEndpoint(updated.ok ? updated.value : null);
        return;
      }
      const result = await send(configured.value.provider, controller.signal);
      if (active.current !== controller) return;
      // Applying a successful proposal changes the revision this request watched.
      detach();
      if (result.ok) apply(result.value, configured.value.modelId);
      else {
        setError(result.error.message);
        setNeedsProvider(
          [
            'managed_account_required',
            'insufficient_credits',
            'credential_unavailable',
            'text_sharing_required',
            'quota_exceeded',
            'model_unavailable',
          ].includes(result.error.code),
        );
      }
    } catch {
      if (active.current === controller)
        setError(
          source.kind === 'agent-path'
            ? 'Could not suggest modules. Try again.'
            : 'Could not request draft help. Your saved draft is available.',
        );
    } finally {
      detach();
      release();
      if (active.current === controller) cancel();
    }
  }

  return {
    endpoint,
    pending,
    error,
    needsProvider,
    run,
    cancel,
    isRunning: () => active.current !== null,
  };
}

export function useDraftGuide(enabled: boolean) {
  const request = useDraftRequest(enabled);
  return {
    ...request,
    run: (
      draft: Pick<DraftSummary, 'id' | 'revision'>,
      input: Parameters<typeof generateDraft>[1],
      apply: (details: DraftDetails) => void,
    ) =>
      request.run(
        { kind: 'creation', draft },
        (provider, signal) => generateDraft(provider, input, signal),
        (details, draftingModel) => apply({ ...details, draftingModel }),
      ),
  };
}
