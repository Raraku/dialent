import type { VoiceBridge, VoiceCapabilities, VoiceEvent } from './contracts';
import { recognitionReadiness } from './readiness';
import { foregroundBusyMessage, reserveForeground } from '@/services/foreground';

export const draftSpeechLimitMs = 5 * 60_000;
export const draftSpeechTextLimit = 2000;
export type DraftSpeechField = 'goal' | 'answer';

type Operation = {
  id: string;
  sequence: number;
  startedAt: number | null;
  apply: (text: string) => void;
  release: () => void;
};

type Snapshot = {
  phase: 'idle' | 'authorizing' | 'starting' | 'listening' | 'finishing' | 'stopping';
  target: DraftSpeechField | null;
  feedbackTarget: DraftSpeechField | null;
  capabilities: VoiceCapabilities | null | undefined;
  partial: string;
  notice: string;
  error: string;
  exhausted: boolean;
};

let nextOperation = 0;

export function createDraftDictation(voice: VoiceBridge | null, canCapture: () => boolean) {
  let state: Snapshot = {
    phase: 'idle',
    target: null,
    feedbackTarget: null,
    capabilities: voice ? undefined : null,
    partial: '',
    notice: '',
    error: '',
    exhausted: false,
  };
  let operation: Operation | undefined;
  let lifetime = 0;
  let reading = 0;
  let connected = false;
  let spentMs = 0;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function update(patch: Partial<Snapshot>) {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  }

  function stopClock(current: Operation) {
    clearTimeout(deadline);
    deadline = undefined;
    if (current.startedAt !== null) {
      spentMs += Math.max(0, Date.now() - current.startedAt);
      current.startedAt = null;
    }
  }

  function idle(patch?: Partial<Snapshot>) {
    update({
      phase: 'idle',
      target: null,
      partial: '',
      exhausted: spentMs >= draftSpeechLimitMs,
      ...patch,
    });
  }

  async function refresh() {
    if (!voice || !connected || state.phase !== 'idle') return;
    const revision = ++reading;
    const result = await voice.capabilities().catch(() => null);
    if (connected && reading === revision && state.phase === 'idle')
      update({ capabilities: result });
  }

  async function cancel(notice = '') {
    const current = operation;
    if (!current || !voice) return;
    operation = undefined;
    stopClock(current);
    update({ phase: 'stopping', partial: '', notice, error: '' });
    let error = '';
    try {
      await voice.stop(current.id);
    } catch {
      error = 'Could not confirm that the microphone stopped.';
    } finally {
      current.release();
      idle({ error });
    }
  }

  async function finish() {
    const current = operation;
    if (!voice || !current || state.phase !== 'listening') return;
    update({ phase: 'finishing' });
    try {
      await voice.finishCapture(current.id);
    } catch {
      if (operation === current) {
        await cancel();
        update({ error: 'Could not finish this spoken turn. You can type instead.' });
      }
    }
  }

  function onEvent(event: VoiceEvent) {
    const current = operation;
    if (
      event.kind === 'audio.interrupted' ||
      !current ||
      event.operationId !== current.id ||
      event.sequence <= current.sequence ||
      event.kind.startsWith('playback.')
    )
      return;
    if (!connected || !canCapture()) {
      void cancel();
      return;
    }
    current.sequence = event.sequence;
    if (event.kind === 'capture.started') {
      if (state.phase !== 'starting') return;
      current.startedAt = Date.now();
      update({ phase: 'listening' });
      deadline = setTimeout(() => void finish(), Math.max(0, draftSpeechLimitMs - spentMs));
      return;
    }
    if (event.kind === 'capture.partial') {
      if (state.phase === 'listening' || state.phase === 'finishing')
        update({ partial: event.text });
      return;
    }
    if (event.kind === 'capture.draining') {
      stopClock(current);
      update({ phase: 'finishing' });
      return;
    }
    operation = undefined;
    stopClock(current);
    current.release();
    if (event.kind !== 'capture.final') {
      idle(
        event.kind === 'error'
          ? { error: event.detail }
          : { notice: 'Speech paused. Tap Speak when you’re ready to try again.' },
      );
      return;
    }
    const text = event.text.trim();
    if (!text || text.length > draftSpeechTextLimit) {
      idle({ error: 'Try a shorter spoken turn or type your response.' });
      return;
    }
    idle({ notice: 'Check the recognized text. You can edit it before sending.' });
    current.apply(text);
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    connect() {
      connected = true;
      lifetime++;
      const subscription = voice?.addListener('onVoiceEvent', onEvent);
      void refresh();
      return () => {
        connected = false;
        lifetime++;
        reading++;
        subscription?.remove();
        if (state.phase === 'authorizing') idle();
        void cancel();
      };
    },
    refresh,
    async authorize(target: DraftSpeechField) {
      if (!voice || !connected || !canCapture() || state.phase !== 'idle') return;
      const scope = lifetime;
      reading++;
      update({ phase: 'authorizing', target, feedbackTarget: target, notice: '', error: '' });
      try {
        const capabilities = await voice.requestPermissions();
        if (connected && lifetime === scope) idle({ capabilities });
      } catch {
        if (connected && lifetime === scope)
          idle({ error: 'Could not check voice permissions. You can type or open iOS Settings.' });
      }
    },
    async start(target: DraftSpeechField, apply: (text: string) => void) {
      if (!voice || !connected || !canCapture() || state.phase !== 'idle' || state.exhausted)
        return;
      const issue = recognitionReadiness(state.capabilities ?? null);
      if (issue) {
        update({ feedbackTarget: target, error: issue });
        return;
      }
      const release = reserveForeground(() => void cancel());
      if (!release) {
        update({ feedbackTarget: target, error: foregroundBusyMessage });
        return;
      }
      reading++;
      const current = {
        id: `draft-speech-${++nextOperation}`,
        sequence: 0,
        startedAt: null,
        apply,
        release,
      };
      operation = current;
      update({
        phase: 'starting',
        target,
        feedbackTarget: target,
        partial: '',
        notice: '',
        error: '',
      });
      try {
        await voice.startCapture(current.id);
      } catch {
        if (operation !== current) return;
        operation = undefined;
        stopClock(current);
        current.release();
        idle({ error: 'Could not start local recognition. Check the microphone or type instead.' });
      }
    },
    finish,
    cancel,
    isBusy: () => state.phase !== 'idle',
  };
}
