import {
  requestIdSchema,
  type AppErrorCode,
  type PracticeTurn,
  type Result,
  type SessionId,
  type WebContextBlock,
} from '@/domain/contracts';
import type { PracticeVisual } from '@/domain/practice-visual';
import { generateReply } from '@/services/inference/generate-text';
import { foregroundBusyMessage, reserveForeground } from '@/services/foreground';
import type { TextGenerationPort } from '@/services/ports';
import type { VoiceBridge, VoiceEvent } from '@/services/voice/contracts';
import {
  includeReferencedAttachment,
  maxPracticeUtterance,
  practiceMessages,
  type PracticePrompt,
} from './context';
import { isContextSaveRequest, webContextSaveRequest } from './context-tool';

type Phase =
  'idle' | 'starting' | 'listening' | 'finishing' | 'responding' | 'speaking' | 'stopping';
type Operation = {
  id: string;
  sequence: number;
  kind: 'capture' | 'playback';
  release: () => void;
};
type Reply = { sequence: number; text: string; offset: number; visual?: PracticeVisual };
type PendingReply = { opening: boolean } | { text: string; visual?: PracticeVisual };
type RecoveryAction = 'credits' | 'signIn' | 'connection' | 'microphone';
type Snapshot = {
  phase: Phase;
  muted: boolean;
  caption: { text: string; final: boolean } | null;
  reply: Reply | null;
  visual: PracticeVisual | null;
  turnVisuals: Readonly<Partial<Record<number, PracticeVisual>>>;
  turns: readonly PracticeTurn[];
  opened: boolean;
  closing: 'end' | 'expiry' | null;
  error: string;
  recoveryRequired: boolean;
  recoveryAction: RecoveryAction | null;
  retryAvailable: boolean;
  unsavedSpeech: boolean;
};

type Dependencies = {
  sessionId: SessionId;
  instructions: PracticePrompt;
  voice: VoiceBridge;
  prepareProviders: () => Promise<(allowWebTools: boolean) => Result<TextGenerationPort>>;
  canRun: () => boolean;
  screenVisible: () => boolean;
  audioDuration: () => number;
  nearTarget: () => boolean;
  record: (turn: PracticeTurn) => Result<void>;
  pause: () => Result<void>;
  saveContext?: (sequence: number, text: string) => Result<{ text: string }>;
  saveWebContext?: (sequence: number, blocks: readonly WebContextBlock[]) => Result<number>;
  refreshInstructions?: () => Result<PracticePrompt>;
};

let nextOperation = 0;
export const practiceUserTurnLimit = 40;
const audioPaused = 'Audio paused. Check your audio route before resuming.';
const retryableReplies = new Set<AppErrorCode>([
  'insufficient_credits',
  'managed_account_required',
  'credential_unavailable',
  'text_sharing_required',
  'endpoint_unavailable',
  'provider_timeout',
  'rate_limited',
  'quota_exceeded',
  'invalid_response',
  'incomplete_reply',
]);

function recoveryFor(code?: AppErrorCode): RecoveryAction | undefined {
  if (code === 'insufficient_credits') return 'credits';
  if (code === 'managed_account_required') return 'signIn';
  if (code === 'credential_unavailable' || code === 'text_sharing_required') return 'connection';
}

export function createPracticeController({
  sessionId,
  instructions: initialInstructions,
  voice,
  prepareProviders,
  canRun,
  screenVisible,
  audioDuration,
  nearTarget,
  record,
  pause,
  saveContext,
  saveWebContext,
  refreshInstructions,
}: Dependencies) {
  let state: Snapshot = {
    phase: 'idle',
    muted: false,
    caption: null,
    reply: null,
    visual: null,
    turnVisuals: {},
    turns: [],
    opened: false,
    closing: null,
    error: '',
    recoveryRequired: false,
    recoveryAction: null,
    retryAvailable: false,
    unsavedSpeech: false,
  };
  let instructions = initialInstructions;
  let recentWebBlocks: readonly WebContextBlock[] = [];
  let current: Operation | null = null;
  let request: AbortController | null = null;
  let generation = 0;
  let sequence = 0;
  let userTurns = 0;
  let openingAttempted = false;
  let connected = false;
  let stopPending: Promise<void> | null = null;
  let audioStop: Promise<void> | null = null;
  let audio: { id: string; ready: Promise<void> } | null = null;
  let providers: ReturnType<Dependencies['prepareProviders']> | null = null;
  let covered = false;
  let resolveDrain: ((complete: boolean) => void) | undefined;
  let frozen: Promise<{ turns: readonly PracticeTurn[]; partial: boolean }> | undefined;
  let sourceIncomplete = false;
  let pendingReply: PendingReply | undefined;
  const listeners = new Set<() => void>();

  function update(patch: Partial<Snapshot>) {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  }

  function begin(kind: Operation['kind']) {
    const release = reserveForeground(() => void stop());
    if (!release) return null;
    current = { id: `practice-${++nextOperation}`, sequence: 0, kind, release };
    return current.id;
  }

  function finishOperation() {
    const operation = current;
    current = null;
    operation?.release();
  }

  function append(
    role: PracticeTurn['role'],
    text: string,
    delivery: PracticeTurn['delivery'],
    visual?: PracticeVisual,
  ) {
    const turn = { sequence: sequence + 1, role, text, delivery };
    const result = record(turn);
    if (!result.ok) {
      sourceIncomplete = true;
      update({ error: result.error.message });
      return false;
    }
    sequence = turn.sequence;
    if (role === 'user') userTurns++;
    update({
      turns: [...state.turns, turn],
      ...(visual ? { turnVisuals: { ...state.turnVisuals, [turn.sequence]: visual } } : {}),
    });
    return true;
  }

  function settleReply(finished: boolean) {
    const reply = state.reply;
    if (!reply) return;
    const text = reply.text.slice(0, finished ? undefined : reply.offset).trim();
    if (text) append('assistant', text, finished ? 'spoken' : 'interrupted', reply.visual);
    update({ reply: null, ...(text ? { opened: true } : {}) });
  }

  function cancel() {
    const operation = current;
    current = null;
    if (operation?.kind === 'capture' || state.reply || request) sourceIncomplete = true;
    resolveDrain?.(false);
    request?.abort();
    request = null;
    generation++;
    settleReply(false);
    if (state.caption?.final === false) update({ caption: null, unsavedSpeech: true });
    if (!operation) {
      if (!stopPending) update({ phase: 'idle' });
      return stopPending ?? Promise.resolve();
    }
    update({ phase: 'stopping' });
    const pending = voice
      .stop(operation.id)
      .catch(() => {
        update({ error: 'Could not confirm that audio stopped.' });
      })
      .finally(() => {
        operation.release();
        if (stopPending !== pending) return;
        stopPending = null;
        update({ phase: 'idle' });
      });
    stopPending = pending;
    return pending;
  }

  function pauseWithError(message: string, action?: RecoveryAction, retry?: PendingReply) {
    pendingReply = retry;
    if (!retry) sourceIncomplete = true;
    else if ('text' in retry && state.reply?.offset === 0) settleReply(false);
    void stop();
    const result = pause();
    update({
      error: result.ok ? message : result.error.message,
      recoveryRequired: true,
      recoveryAction: action ?? null,
      retryAvailable: Boolean(retry),
    });
  }

  function prepareAudio() {
    // Read the locked-device credentials while the user is starting or resuming the call.
    providers ??= prepareProviders().catch(() => () => ({
      ok: false,
      error: { code: 'credential_unavailable', message: 'Could not prepare the AI connection.' },
    }));
    if (!audio && voice.startConversationAudio) {
      const id = `practice-audio-${++nextOperation}`;
      audio = {
        id,
        ready: voice.startConversationAudio(id, state.muted, audioDuration()),
      };
    }
    return { audio, providers };
  }

  function releaseAudio() {
    providers = null;
    covered = false;
    const session = audio;
    audio = null;
    if (!session || !voice.stopConversationAudio) return audioStop;
    const pending = voice
      .stopConversationAudio(session.id)
      .catch(() => update({ error: 'Could not confirm that conversation audio stopped.' }))
      .finally(() => {
        if (audioStop === pending) audioStop = null;
      });
    audioStop = pending;
    return pending;
  }

  async function stop() {
    await Promise.all([cancel(), releaseAudio()]);
  }

  function unplayedReply(): PendingReply | undefined {
    const reply = state.reply;
    if (reply?.offset !== 0 || state.phase === 'speaking') return;
    return { text: reply.text, ...(reply.visual ? { visual: reply.visual } : {}) };
  }

  async function speak(reply: { text: string; visual?: PracticeVisual }) {
    const id = begin('playback');
    if (!id) {
      pauseWithError(foregroundBusyMessage, undefined, reply);
      return;
    }
    update({
      phase: 'starting',
      reply: { ...reply, sequence: sequence + 1, offset: 0 },
      ...(reply.visual ? { visual: reply.visual } : {}),
    });
    try {
      if (audio) await voice.play(id, reply.text, audio.id);
      else await voice.play(id, reply.text);
    } catch {
      if (current?.id === id)
        pauseWithError(
          'Could not play the reply. Check the audio output before resuming.',
          undefined,
          unplayedReply(),
        );
    }
  }

  async function respond(opening: boolean) {
    if (frozen || !connected || !canRun() || state.phase !== 'idle') return;
    const release = reserveForeground(() => void stop());
    if (!release) {
      pauseWithError(foregroundBusyMessage);
      return;
    }
    const controller = new AbortController();
    controller.signal.addEventListener('abort', release, { once: true });
    request = controller;
    const version = ++generation;
    const live = () =>
      connected && request === controller && !controller.signal.aborted && canRun();
    update({ phase: 'responding', error: '' });
    try {
      const prepared = prepareAudio();
      try {
        await prepared.audio?.ready;
      } catch {
        if (live()) {
          request = null;
          pauseWithError('Could not start conversation audio. Check the audio route.', undefined, {
            opening,
          });
        }
        return;
      }
      const selectProvider = await prepared.providers;
      if (!live()) return;
      const configured = selectProvider(!opening);
      if (!configured.ok) {
        request = null;
        release();
        pauseWithError(configured.error.message, recoveryFor(configured.error.code), { opening });
        return;
      }
      const wrapUp = nearTarget()
        ? '\n\nThe session reached its target duration. Briefly sum up the most useful point and leave a natural place to stop.'
        : '';
      const spokenReply =
        '\n\nReplies are spoken. Explain the answer in words the user can follow.';
      const screenUnavailable =
        !screenVisible() || covered
          ? ' The user cannot see the screen. Make the narration self-contained and avoid screen directions.'
          : '';
      const basePrompt = {
        ...instructions,
        text: instructions.text + spokenReply + screenUnavailable + wrapUp,
      };
      const latest = state.turns.at(-1);
      const webContextImport =
        !opening && saveWebContext && latest?.role === 'user'
          ? webContextSaveRequest(latest.text)
          : undefined;
      const offerContextTool =
        !opening &&
        !webContextImport &&
        saveContext &&
        latest?.role === 'user' &&
        isContextSaveRequest(latest.text);
      if (webContextImport === 'search') recentWebBlocks = [];
      const prompt =
        !opening && !offerContextTool && !webContextImport && latest?.role === 'user'
          ? includeReferencedAttachment(basePrompt, latest.text)
          : basePrompt;
      const reply = await generateReply(
        configured.value,
        {
          request_id: requestIdSchema.parse(`practice-response-${sessionId}-${version}`),
          generation: version,
          purpose: 'conversation',
          instructions: prompt.text,
          messages: practiceMessages(state.turns, prompt, opening),
          ...(prompt.savedAttachments?.length && !webContextImport
            ? { savedAttachments: prompt.savedAttachments }
            : {}),
          ...(offerContextTool ? { offerContextTool: true } : {}),
          ...(!opening && !offerContextTool && !webContextImport
            ? { practiceVisual: state.visual ? { previous: state.visual } : {} }
            : {}),
          ...(webContextImport
            ? {
                webContextImport,
                ...(webContextImport === 'recent' ? { recentWebBlocks } : {}),
              }
            : {}),
        },
        controller.signal,
      );
      if (!live()) return;
      request = null;
      release();
      let spoken: string;
      if (reply.ok && 'webBlocks' in reply.value && reply.value.webBlocks)
        recentWebBlocks = reply.value.webBlocks;
      if (!reply.ok) {
        if (webContextImport && !recoveryFor(reply.error.code)) {
          spoken = `I couldn’t save the source excerpts. ${reply.error.message}`;
        } else if (
          offerContextTool &&
          (reply.error.code === 'unsupported_request' ||
            reply.error.code === 'invalid_response' ||
            reply.error.code === 'incomplete_reply')
        ) {
          spoken =
            screenVisible() && !covered
              ? 'I couldn’t save that note. You can add it under Brief and notes.'
              : 'I couldn’t save that note. You can add it later.';
        } else {
          const code = reply.error.code;
          pauseWithError(
            code === 'context_limit'
              ? 'The model’s context limit was reached. End this session and try a shorter brief, fewer notes, or a model with a larger context window.'
              : reply.error.message,
            recoveryFor(code),
            retryableReplies.has(code) ? { opening } : undefined,
          );
          return;
        }
      } else if ('importedWebBlocks' in reply.value) {
        if (!webContextImport || !saveWebContext || !latest) return;
        const result = saveWebContext(latest.sequence, reply.value.importedWebBlocks);
        if (result.ok) {
          const updated = refreshInstructions?.();
          if (updated?.ok) instructions = updated.value;
          const count = result.value;
          spoken = count
            ? `I saved ${count} source ${count === 1 ? 'excerpt' : 'excerpts'} for future conversations.`
            : 'Those source excerpts are already in my memory.';
        } else {
          spoken = `I couldn’t save the source excerpts. ${result.error.message}`;
        }
      } else if ('contextNote' in reply.value) {
        if (!offerContextTool || !saveContext || !latest) return;
        const result = saveContext(latest.sequence, reply.value.contextNote);
        if (result.ok) {
          const updated = refreshInstructions?.();
          if (updated?.ok) instructions = updated.value;
          spoken = `I saved this for future conversations. ${result.value.text}`;
        } else {
          spoken = `I couldn’t save that note. ${result.error.message}`;
        }
      } else {
        spoken = offerContextTool
          ? 'I didn’t save a note from that request. Tell me what you’d like to keep.'
          : reply.value.text;
      }
      const visual = reply.ok && 'text' in reply.value ? reply.value.visual : undefined;
      await speak({ text: spoken, ...(visual ? { visual } : {}) });
    } catch {
      if (live()) {
        request = null;
        pauseWithError('Could not get a reply. Check the connection before resuming.', undefined, {
          opening,
        });
      }
    } finally {
      release();
      if (request === controller) request = null;
    }
  }

  function onEvent(event: VoiceEvent) {
    if (!connected) return;
    if (event.kind === 'conversation.proximity') {
      if (event.conversationId === audio?.id) covered = event.covered;
      return;
    }
    if (event.kind === 'audio.interrupted') {
      if (!frozen && !state.recoveryRequired && canRun()) pauseWithError(audioPaused);
      return;
    }
    if (!current || current.id !== event.operationId || event.sequence <= current.sequence) return;
    if (
      (event.kind.startsWith('capture.') && current.kind !== 'capture') ||
      (event.kind.startsWith('playback.') && current.kind !== 'playback')
    )
      return;
    current.sequence = event.sequence;
    if (event.kind === 'stopped' || event.kind === 'error') {
      const retry = unplayedReply();
      if (current.kind === 'capture') {
        sourceIncomplete = true;
        if (event.code) update({ unsavedSpeech: true });
      }
      finishOperation();
      settleReply(false);
      if (resolveDrain) {
        resolveDrain(false);
        return;
      }
      pauseWithError(
        event.kind === 'stopped' ? audioPaused : event.detail,
        recoveryFor(event.code),
        retry,
      );
      return;
    }
    if (frozen && !resolveDrain) return;
    if (!canRun()) {
      resolveDrain?.(false);
      return;
    }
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
      case 'capture.silence':
        finishOperation();
        update({ phase: 'idle', caption: null });
        if (resolveDrain) resolveDrain(true);
        else void listen();
        break;
      case 'capture.final': {
        finishOperation();
        const text = event.text.trim();
        update({ phase: 'idle', caption: { text, final: true } });
        if (!text || text.length > maxPracticeUtterance) {
          sourceIncomplete = true;
          resolveDrain?.(false);
          update({
            caption: null,
            error: 'Try a shorter spoken turn.',
            unsavedSpeech: Boolean(text),
          });
          if (audio && !frozen) pauseWithError(state.error);
          break;
        }
        const recorded = append('user', text, 'final');
        if (resolveDrain) resolveDrain(recorded);
        else if (recorded) void respond(false);
        else pauseWithError(state.error);
        if (!recorded) update({ caption: null, unsavedSpeech: true });
        break;
      }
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
        finishOperation();
        settleReply(true);
        update({ phase: 'idle' });
        if (state.error) pauseWithError(state.error);
        else if (userTurns >= practiceUserTurnLimit) void releaseAudio();
        else void listen();
        break;
    }
  }

  async function listen() {
    if (
      frozen ||
      !connected ||
      !canRun() ||
      state.muted ||
      state.recoveryRequired ||
      userTurns >= practiceUserTurnLimit
    )
      return;
    if (current?.kind === 'playback' || request) await cancel();
    if (audioStop) await audioStop;
    if (
      frozen ||
      !connected ||
      !canRun() ||
      state.muted ||
      state.recoveryRequired ||
      state.phase !== 'idle'
    )
      return;
    const id = begin('capture');
    if (!id) {
      pauseWithError(foregroundBusyMessage);
      return;
    }
    update({ phase: 'starting', caption: null, error: '', unsavedSpeech: false });
    try {
      const prepared = prepareAudio();
      if (prepared.audio) await prepared.audio.ready;
      if (current?.id !== id) return;
      if (voice.startConversationCapture) {
        if (prepared.audio) await voice.startConversationCapture(id, prepared.audio.id);
        else await voice.startConversationCapture(id);
      } else await voice.startCapture(id);
    } catch {
      if (current?.id === id)
        pauseWithError(
          'Could not start local recognition. Check permissions and the microphone route.',
          'microphone',
        );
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
      const subscription = voice.addListener('onVoiceEvent', onEvent);
      return () => {
        connected = false;
        subscription.remove();
        void stop();
      };
    },
    open() {
      if (frozen || openingAttempted || !connected || !canRun()) return;
      openingAttempted = true;
      return respond(true);
    },
    hasConversationAudio: () => audio !== null,
    waitForAudioStop: async () => {
      await Promise.all([stopPending, audioStop]);
    },
    resumeWith(context: PracticePrompt) {
      instructions = context;
      generation++;
      openingAttempted = true;
      update({ error: '', recoveryRequired: false, recoveryAction: null, retryAvailable: false });
    },
    resumeFailed(message: string, action?: RecoveryAction) {
      update({ error: message, recoveryRequired: true, recoveryAction: action ?? null });
    },
    async retryReply() {
      const reply = pendingReply;
      if (!reply || frozen || !connected || !canRun() || state.phase !== 'idle') return;
      pendingReply = undefined;
      if ('opening' in reply) await respond(reply.opening);
      else {
        const version = generation;
        update({ phase: 'starting' });
        try {
          await prepareAudio().audio?.ready;
        } catch {
          if (version === generation && canRun()) pauseWithError(audioPaused, undefined, reply);
          return;
        }
        if (version === generation && !frozen && connected && canRun()) await speak(reply);
      }
    },
    listen,
    async finish() {
      const operation = current;
      if (frozen || operation?.kind !== 'capture' || state.phase !== 'listening') return;
      update({ phase: 'finishing' });
      try {
        await voice.finishCapture(operation.id);
      } catch {
        if (current?.id === operation.id) pauseWithError('Could not finish this spoken turn.');
      }
    },
    toggleMute() {
      update({ muted: !state.muted });
      if (state.muted && current?.kind === 'capture') void cancel();
      const id = audio?.id;
      if (id) {
        void voice.setConversationMuted?.(id, state.muted).catch(() => {
          if (audio?.id === id) pauseWithError('Could not change the microphone state.');
        });
      }
    },
    finishForRecap(expired = false) {
      if (frozen) return frozen;
      frozen = (async () => {
        const operation = current;
        if (
          operation?.kind === 'capture' &&
          (state.phase === 'listening' || state.phase === 'finishing')
        ) {
          const needsFinish = state.phase === 'listening';
          const drained = new Promise<boolean>((resolve) => {
            const timeout = setTimeout(() => resolveDrain?.(false), 750);
            resolveDrain = (complete) => {
              clearTimeout(timeout);
              resolveDrain = undefined;
              resolve(complete);
            };
          });
          if (needsFinish) {
            update({ phase: 'finishing' });
            void voice.finishCapture(operation.id).catch(() => resolveDrain?.(false));
          }
          if (!(await drained)) sourceIncomplete = true;
        }
        await stop();
        return { turns: [...state.turns], partial: sourceIncomplete || Boolean(pendingReply) };
      })();
      update({ closing: expired ? 'expiry' : 'end' });
      return frozen;
    },
    stop,
  };
}
