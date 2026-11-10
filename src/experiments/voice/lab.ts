import { requestIdSchema, type Result } from '@/domain/contracts';
import { FixtureTextProvider } from '@/fixtures/text-provider';
import type { TextGenerationPort } from '@/services/ports';
import { foregroundBusyMessage, reserveForeground } from '@/services/foreground';
import { modelErrorMessage } from '@/services/inference/openai-compatible';
import type { VoiceBridge, VoiceCapabilities, VoiceEvent } from '@/services/voice/contracts';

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
  | 'starting'
  | 'listening'
  | 'finishing'
  | 'responding'
  | 'speaking'
  | 'stopping';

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
};

const initial: Snapshot = {
  capabilities: null,
  phase: 'idle',
  caption: null,
  reply: null,
  notice: '',
  error: '',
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
) {
  let state = initial;
  let connected = false;
  let lifetime = 0;
  let version = 0;
  let current: { id: string; type: 'capture' | 'playback'; sequence: number } | null = null;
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

  function begin(type: 'capture' | 'playback') {
    current = { id: `voice-${++nextOperation}`, type, sequence: 0 };
    return current.id;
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

  async function startPlayback(text: string, source: 'sample' | 'endpoint' = 'sample') {
    const id = begin('playback');
    update({
      phase: 'starting',
      reply: { text, offset: 0, playback: 'pending', source },
      error: '',
      notice: '',
    });
    try {
      await bridge.play(id, text);
    } catch (error) {
      if (current?.id === id) finishOperation('', errorText(error));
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
          if (reply.length > 1000) throw new Error('The reply was too long for this voice test.');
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
      event.kind === 'audio.interrupted' ||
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
      case 'playback.finished':
        current = null;
        releaseWork();
        if (state.reply)
          update({
            phase: 'idle',
            reply: { ...state.reply, offset: state.reply.text.length, playback: 'finished' },
            notice: 'Playback finished.',
          });
        break;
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
        void stop(true);
      };
    },
    refresh,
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
      const id = begin('capture');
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
      await startPlayback(sampleReply);
    },
    stop: () => stop(),
  };
}
