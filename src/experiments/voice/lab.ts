import { requestIdSchema, type Result } from '@/domain/contracts';
import { FixtureTextProvider } from '@/fixtures/text-provider';
import type { TextGenerationPort } from '@/services/ports';
import { foregroundBusyMessage, reserveForeground } from '@/services/foreground';
import { modelErrorMessage } from '@/services/inference/openai-compatible';
import type {
  ComparisonMeasurement,
  ComparisonVoice,
  VoiceBridge,
  VoiceCapabilities,
  VoiceEvent,
} from '@/services/voice/contracts';

export const sampleReply =
  'An index can make a particular query faster, while adding work every time a row changes. Picture the index at the back of a book. Finding a subject is quick, but the index must stay current as the book changes. Which query would you look at first to decide if keeping the index is worth it?';

const mockProvider = new FixtureTextProvider([
  'Let’s use an example. ',
  'An index helps a lookup, but it adds work when you insert or update a row. ',
  'What would you measure to tell whether that tradeoff is worth it?',
]);

type Phase =
  | 'idle'
  | 'authorizing'
  | 'preparing'
  | 'starting'
  | 'listening'
  | 'finishing'
  | 'responding'
  | 'speaking'
  | 'stopping';
type ComparisonTrial = { voice: ComparisonVoice; lockScreen: boolean };
type Operation = {
  id: string;
  type: 'capture' | 'playback' | 'preparation';
  sequence: number;
  comparison?: ComparisonTrial;
  measurement?: ComparisonMeasurement;
};

type Snapshot = {
  capabilities: VoiceCapabilities | null;
  phase: Phase;
  caption: { text: string; final: boolean } | null;
  reply: {
    text: string;
    offset: number;
    playback: 'pending' | 'finished' | 'stopped';
    source: 'sample' | 'endpoint';
  } | null;
  notice: string;
  error: string;
  comparisons: Partial<Record<ComparisonVoice, { foreground?: number; background?: number }>>;
};

const initial: Snapshot = {
  capabilities: null,
  phase: 'idle',
  caption: null,
  reply: null,
  notice: '',
  error: '',
  comparisons: {},
};

let nextOperation = 0;

export type EndpointReply = {
  resolveProvider: () => Promise<Result<{ provider: TextGenerationPort }>>;
};

/** Phase 4 harness. Text exists only in this screen's running state. */
export function createVoiceLab(
  bridge: VoiceBridge,
  provider: TextGenerationPort = mockProvider,
  canStart = () => true,
  sampleText = sampleReply,
) {
  let state = initial;
  let connected = false;
  let lifetime = 0;
  let version = 0;
  let current: Operation | null = null;
  let response: AbortController | null = null;
  let pendingEndpoint: EndpointReply | null = null;
  let release: (() => void) | null = null;
  const listeners = new Set<() => void>();

  function update(changes: Partial<Snapshot>) {
    state = { ...state, ...changes };
    listeners.forEach((listener) => listener());
  }

  function errorText(error: unknown) {
    return error instanceof Error ? error.message : 'The voice test could not continue.';
  }

  function begin(type: Operation['type']) {
    const operation: Operation = { id: `voice-${++nextOperation}`, type, sequence: 0 };
    current = operation;
    return operation;
  }

  function acquire() {
    if (!canStart()) {
      update({ error: 'Finish the current conversation before using the Voice Lab.' });
      return false;
    }
    release = reserveForeground(() => void stop());
    if (!release) update({ error: foregroundBusyMessage });
    return Boolean(release);
  }

  function releaseWork() {
    release?.();
    release = null;
  }

  function finishOperation(message: string, error = '') {
    current = null;
    pendingEndpoint = null;
    releaseWork();
    update({
      phase: 'idle',
      notice: message,
      error,
      ...(state.reply?.playback === 'pending'
        ? { reply: { ...state.reply, playback: 'stopped' as const } }
        : {}),
    });
  }

  async function refresh() {
    const scope = lifetime;
    try {
      const capabilities = await bridge.capabilities();
      if (connected && scope === lifetime) update({ capabilities });
    } catch (error) {
      if (connected && scope === lifetime) update({ error: errorText(error) });
    }
  }

  async function startPlayback(
    text: string,
    source: 'sample' | 'endpoint' = 'sample',
    comparison?: ComparisonTrial,
  ) {
    const operation = begin('playback');
    if (comparison) operation.comparison = comparison;
    update({
      phase: 'starting',
      reply: { text, offset: 0, playback: 'pending', source },
      error: '',
      notice: '',
    });
    try {
      if (comparison && bridge.playComparison)
        await bridge.playComparison(operation.id, text, comparison.voice, comparison.lockScreen);
      else await bridge.play(operation.id, text);
    } catch (error) {
      if (current === operation) finishOperation('', errorText(error));
    }
  }

  async function generateReply(text: string, endpoint: EndpointReply | null) {
    const generation = ++version;
    const controller = new AbortController();
    response = controller;
    update({ phase: 'responding', notice: '', error: '' });
    const requestId = requestIdSchema.parse(`voice-response-${++nextOperation}`);
    let reply = '';
    let sequence = -1;
    try {
      const configured = endpoint ? await endpoint.resolveProvider() : null;
      if (!connected || version !== generation || controller.signal.aborted) return;
      if (configured && !configured.ok) throw new Error(configured.error.message);
      for await (const event of (configured?.value.provider ?? provider).stream(
        {
          request_id: requestId,
          generation,
          purpose: 'conversation',
          instructions: endpoint
            ? 'This is a short conversational practice turn. Reply in one or two short spoken sentences with a helpful explanation or follow-up question. Use plain text and never score the speaker.'
            : 'Use the authored voice test reply.',
          messages: [{ role: 'user', content: text }],
        },
        controller.signal,
      )) {
        if (!connected || version !== generation || controller.signal.aborted) return;
        if (
          event.request_id !== requestId ||
          event.generation !== generation ||
          event.sequence <= sequence
        )
          continue;
        sequence = event.sequence;
        if (event.payload.type === 'text.delta') {
          reply += event.payload.text;
        }
        if (event.payload.type === 'response.failed')
          throw new Error(event.payload.message ?? modelErrorMessage(event.payload.code));
        if (event.payload.type === 'response.completed' && reply.trim()) {
          response = null;
          await startPlayback(reply, endpoint ? 'endpoint' : 'sample');
          return;
        }
      }
      if (connected && version === generation && !controller.signal.aborted)
        finishOperation('', 'No complete reply arrived.');
    } catch (error) {
      if (connected && version === generation && !controller.signal.aborted)
        finishOperation('', errorText(error));
    } finally {
      if (response === controller) response = null;
    }
  }

  function onEvent(event: VoiceEvent) {
    if (
      !connected ||
      !('operationId' in event) ||
      current?.id !== event.operationId ||
      event.sequence <= current.sequence
    )
      return;
    if (
      (event.kind.startsWith('capture.') && current.type !== 'capture') ||
      (event.kind.startsWith('playback.') && current.type !== 'playback')
    )
      return;
    current.sequence = event.sequence;
    switch (event.kind) {
      case 'capture.started':
        update({ phase: 'listening' });
        break;
      case 'capture.partial':
        update({ caption: { text: event.text, final: false } });
        break;
      case 'capture.draining':
        update({ phase: 'finishing' });
        break;
      case 'capture.final':
        current = null;
        if (!event.text.trim()) {
          finishOperation('', 'No words were recognized.');
          break;
        }
        update({ caption: { text: event.text, final: true } });
        const endpoint = pendingEndpoint;
        pendingEndpoint = null;
        void generateReply(event.text, endpoint);
        break;
      case 'playback.started':
        if (event.comparison) current.measurement = event.comparison;
        update({ phase: 'speaking' });
        break;
      case 'playback.progress':
        if (state.reply)
          update({
            reply: {
              ...state.reply,
              offset: Math.max(state.reply.offset, Math.min(event.offset, state.reply.text.length)),
            },
          });
        break;
      case 'playback.finished': {
        const { comparison, measurement } = current;
        current = null;
        releaseWork();
        let notice = 'Playback finished.';
        let comparisons = state.comparisons;
        if (comparison && measurement) {
          const { lockScreen, voice } = comparison;
          if (
            measurement.requestedInBackground === lockScreen &&
            measurement.renderedInBackground === lockScreen
          ) {
            const condition = lockScreen ? 'background' : 'foreground';
            comparisons = {
              ...comparisons,
              [voice]: { ...comparisons[voice], [condition]: measurement.elapsedMs },
            };
          } else {
            notice = 'Playback finished after the app changed state. Run this trial again.';
          }
        }
        if (state.reply)
          update({
            phase: 'idle',
            reply: { ...state.reply, offset: state.reply.text.length, playback: 'finished' },
            comparisons,
            notice,
          });
        break;
      }
      case 'stopped':
        finishOperation(
          event.detail === 'user' ? 'Voice stopped.' : `Voice stopped: ${event.detail}.`,
        );
        break;
      case 'error':
        finishOperation('', event.detail);
        break;
    }
  }

  async function stop(clear = false) {
    const id = current?.id;
    if (!id && !response && !clear) return;
    const stopping = ++version;
    current = null;
    pendingEndpoint = null;
    response?.abort();
    response = null;
    if (clear) {
      state = initial;
      listeners.forEach((listener) => listener());
    } else {
      update({
        phase: id ? 'stopping' : 'idle',
        notice: 'Voice stopped.',
        error: '',
        ...(state.reply?.playback === 'pending'
          ? { reply: { ...state.reply, playback: 'stopped' as const } }
          : {}),
      });
    }
    if (!id) {
      releaseWork();
      return;
    }
    const stopped = release;
    release = null;
    try {
      await bridge.stop(id);
      if (!clear && connected && version === stopping) update({ phase: 'idle' });
    } catch (error) {
      if (!clear && connected && version === stopping) finishOperation('', errorText(error));
    } finally {
      stopped?.();
    }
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
      const subscription = bridge.addListener('onVoiceEvent', onEvent);
      void refresh();
      return () => {
        connected = false;
        lifetime++;
        subscription.remove();
        void stop(true).then(async () => {
          if (!connected) await bridge.releasePhonon?.().catch(() => undefined);
        });
      };
    },
    refresh,
    background() {
      if (!current?.comparison?.lockScreen) void stop();
    },
    async authorize() {
      if (!connected || state.phase !== 'idle') return;
      const scope = lifetime;
      update({ phase: 'authorizing', error: '', notice: '' });
      try {
        const capabilities = await bridge.requestPermissions();
        if (connected && scope === lifetime) update({ capabilities, phase: 'idle' });
      } catch (error) {
        if (connected && scope === lifetime) finishOperation('', errorText(error));
      }
    },
    async listen(endpoint: EndpointReply | null = null) {
      if (!connected || state.phase !== 'idle') return;
      if (!acquire()) return;
      const { id } = begin('capture');
      pendingEndpoint = endpoint;
      update({ phase: 'starting', caption: null, reply: null, notice: '', error: '' });
      try {
        await bridge.startCapture(id);
      } catch (error) {
        if (current?.id === id) finishOperation('', errorText(error));
      }
    },
    async finish() {
      if (!connected || state.phase !== 'listening' || current?.type !== 'capture') return;
      const id = current.id;
      update({ phase: 'finishing' });
      try {
        await bridge.finishCapture(id);
      } catch (error) {
        if (current?.id === id) {
          await stop();
          if (connected && !current) update({ error: errorText(error) });
        }
      }
    },
    async playSample() {
      if (!connected || state.phase !== 'idle') return;
      if (!acquire()) return;
      update({ caption: null });
      await startPlayback(sampleText);
    },
    async preparePhonon() {
      if (!connected || state.phase !== 'idle' || !bridge.preparePhonon || !acquire()) return;
      const operation = begin('preparation');
      update({ phase: 'preparing', reply: null, caption: null, notice: '', error: '' });
      try {
        await bridge.preparePhonon(operation.id);
        if (current === operation) {
          finishOperation('Phonon is ready.');
          await refresh();
        }
      } catch (error) {
        if (current === operation) finishOperation('', errorText(error));
      }
    },
    async compare(voice: ComparisonVoice, lockScreen: boolean) {
      if (!connected || state.phase !== 'idle' || !bridge.playComparison || !acquire()) return;
      update({ caption: null });
      await startPlayback(sampleText, 'sample', { voice, lockScreen });
    },
    stop: () => stop(),
  };
}
