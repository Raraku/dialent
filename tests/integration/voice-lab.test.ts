import { describe, expect, it, vi } from 'vitest';
import type { VoiceBridge, VoiceEvent } from '@/services/voice/contracts';
import { createVoiceLab, sampleReply } from '@/experiments/voice/lab';
import type { TextGenerationPort } from '@/services/ports';
import { FixtureTextProvider } from '@/fixtures/text-provider';
import { voicePreviewText } from '@/services/voice/speech-settings';
import { foregroundInUse } from '@/services/foreground';

const caps = {
  locale: 'en-US',
  localRecognition: true,
  recognizerAvailable: true,
  speechPermission: 'granted',
  microphonePermission: 'granted',
  playbackAvailable: true,
  simulator: false,
} as const;

function fakeBridge() {
  let listener: ((event: VoiceEvent) => void) | undefined;
  const bridge = {
    capabilities: vi.fn(async () => caps),
    requestPermissions: vi.fn(async () => caps),
    startCapture: vi.fn(async (_id: string) => undefined),
    finishCapture: vi.fn(async (_id: string) => undefined),
    play: vi.fn(async (_id: string, _text: string) => undefined),
    playComparison: vi.fn<NonNullable<VoiceBridge['playComparison']>>(async () => undefined),
    stop: vi.fn(async (_id: string) => undefined),
    addListener(_name: 'onVoiceEvent', callback: (event: VoiceEvent) => void) {
      listener = callback;
      return {
        remove: () => {
          listener = undefined;
        },
      };
    },
  } satisfies VoiceBridge;
  return { bridge, emit: (event: VoiceEvent) => listener?.(event) };
}

describe('voice lab event and cancellation boundaries', () => {
  it('compares identical samples and records a lock trial only when audio starts in the background', async () => {
    const { bridge, emit } = fakeBridge();
    const lab = createVoiceLab(bridge);
    const disconnect = lab.connect();
    function finishTrial(
      id: string,
      requestedInBackground: boolean,
      renderedInBackground: boolean,
    ) {
      emit({
        operationId: id,
        sequence: 1,
        kind: 'playback.started',
        comparison: { elapsedMs: 85, requestedInBackground, renderedInBackground },
      });
      emit({ operationId: id, sequence: 2, kind: 'playback.finished' });
    }
    try {
      await lab.compare('martha', false);
      const [foregroundId, foregroundText] = bridge.playComparison.mock.calls[0]!;
      finishTrial(foregroundId, false, false);
      expect(lab.getSnapshot().comparisons).toEqual({ martha: { foreground: 85 } });

      await lab.compare('phonon', true);
      const [backgroundId, backgroundText] = bridge.playComparison.mock.calls[1]!;
      expect(backgroundText).toBe(foregroundText);
      lab.background();
      expect(bridge.stop).not.toHaveBeenCalled();
      finishTrial(backgroundId, true, true);

      await lab.compare('martha', true);
      const [unlockedId] = bridge.playComparison.mock.calls[2]!;
      finishTrial(unlockedId, true, false);
      expect(lab.getSnapshot().comparisons).toEqual({
        martha: { foreground: 85 },
        phonon: { background: 85 },
      });
      expect(bridge.play).not.toHaveBeenCalled();
    } finally {
      disconnect();
    }
  });

  it('plays a completed endpoint reply beyond 1,000 characters without truncation', async () => {
    const reply = 'This explanation continues beyond the old character limit. '.repeat(30).trim();
    const { bridge, emit } = fakeBridge();
    const lab = createVoiceLab(bridge);
    const disconnect = lab.connect();
    try {
      await lab.listen({
        resolveProvider: async () => ({
          ok: true,
          value: { provider: new FixtureTextProvider([reply]) },
        }),
      });
      const [capture] = bridge.startCapture.mock.calls[0]!;
      emit({
        operationId: capture,
        sequence: 1,
        kind: 'capture.final',
        text: 'Please explain that.',
      });
      await vi.waitFor(() => expect(bridge.play).toHaveBeenCalledTimes(1));
      const [playback, text] = bridge.play.mock.calls[0]!;
      expect(text).toBe(reply);
      emit({ operationId: playback, sequence: 1, kind: 'playback.finished' });
      expect(lab.getSnapshot().reply).toMatchObject({
        text: reply,
        playback: 'finished',
        offset: reply.length,
      });
      expect(lab.getSnapshot().error).toBe('');
    } finally {
      disconnect();
    }
  });

  it('previews the settings sample locally and stops playback when the screen disconnects', async () => {
    const { bridge, emit } = fakeBridge();
    const provider = { stream: vi.fn() };
    const preview = createVoiceLab(bridge, provider, () => true, voicePreviewText);
    const disconnect = preview.connect();
    await preview.playSample();
    const [id, text] = bridge.play.mock.calls[0]!;
    expect(text).toBe(voicePreviewText);
    expect(provider.stream).not.toHaveBeenCalled();
    expect(bridge.startCapture).not.toHaveBeenCalled();
    expect(bridge.requestPermissions).not.toHaveBeenCalled();
    expect(foregroundInUse()).toBe(true);
    disconnect();
    await vi.waitFor(() => expect(foregroundInUse()).toBe(false));
    expect(bridge.stop).toHaveBeenCalledWith(id);
    emit({ operationId: id, sequence: 99, kind: 'playback.finished' });
    expect(preview.getSnapshot().reply).toBeNull();
  });
  it('uses the selected endpoint for one finalized turn, then returns to the sample path', async () => {
    const { bridge, emit } = fakeBridge();
    const fixture = new FixtureTextProvider(['A connected reply.']);
    const stream = vi.fn(fixture.stream.bind(fixture));
    const lab = createVoiceLab(bridge);
    const disconnect = lab.connect();
    await lab.listen({
      resolveProvider: async () => ({ ok: true, value: { provider: { stream } } }),
    });
    const [capture] = bridge.startCapture.mock.calls[0]!;
    emit({ operationId: capture, sequence: 1, kind: 'capture.started' });
    emit({ operationId: capture, sequence: 2, kind: 'capture.partial', text: 'Partial caption' });
    expect(stream).not.toHaveBeenCalled();
    emit({ operationId: capture, sequence: 3, kind: 'capture.final', text: 'Final caption' });
    await vi.waitFor(() => expect(bridge.play).toHaveBeenCalledTimes(1));
    expect(stream.mock.calls[0]?.[0].messages).toEqual([
      { role: 'user', content: 'Final caption' },
    ]);
    expect(lab.getSnapshot().reply).toMatchObject({
      source: 'endpoint',
      text: 'A connected reply.',
    });
    const [playback] = bridge.play.mock.calls[0]!;
    emit({ operationId: playback, sequence: 1, kind: 'playback.finished' });
    await lab.listen();
    const [nextCapture] = bridge.startCapture.mock.calls[1]!;
    emit({ operationId: nextCapture, sequence: 1, kind: 'capture.final', text: 'Another caption' });
    await vi.waitFor(() => expect(bridge.play).toHaveBeenCalledTimes(2));
    expect(stream).toHaveBeenCalledTimes(1);
    expect(lab.getSnapshot().reply?.source).toBe('sample');
    disconnect();
  });
  it('only shows full playback after the matching native finish event', async () => {
    const { bridge, emit } = fakeBridge();
    const lab = createVoiceLab(bridge);
    const disconnect = lab.connect();
    await lab.playSample();
    const [id, text] = bridge.play.mock.calls[0]!;
    expect(text).toBe(sampleReply);
    expect(bridge.requestPermissions).not.toHaveBeenCalled();
    expect(bridge.startCapture).not.toHaveBeenCalled();
    emit({ operationId: id, sequence: 1, kind: 'playback.started' });
    expect(lab.getSnapshot().phase).toBe('speaking');
    emit({ operationId: id, sequence: 2, kind: 'playback.progress', offset: 20 });
    emit({ operationId: id, sequence: 1, kind: 'playback.progress', offset: 2 });
    expect(lab.getSnapshot().reply).toMatchObject({ playback: 'pending', offset: 20 });
    emit({ operationId: 'old', sequence: 3, kind: 'playback.finished' });
    expect(lab.getSnapshot().reply?.playback).toBe('pending');
    emit({ operationId: id, sequence: 3, kind: 'playback.finished' });
    expect(lab.getSnapshot()).toMatchObject({
      phase: 'idle',
      reply: { playback: 'finished', offset: text.length },
    });
    disconnect();
  });

  it('interrupts playback and ignores a late native finish', async () => {
    const { bridge, emit } = fakeBridge();
    const lab = createVoiceLab(bridge);
    const disconnect = lab.connect();
    await lab.playSample();
    const [id] = bridge.play.mock.calls[0]!;
    emit({ operationId: id, sequence: 1, kind: 'playback.started' });
    await lab.stop();
    expect(bridge.stop).toHaveBeenCalledWith(id);
    emit({ operationId: id, sequence: 2, kind: 'playback.finished' });
    expect(lab.getSnapshot()).toMatchObject({ phase: 'idle', reply: { playback: 'stopped' } });
    disconnect();
    expect(lab.getSnapshot().reply).toBeNull();
  });

  it('waits for final capture and clears the voice state when the screen closes', async () => {
    const { bridge, emit } = fakeBridge();
    const lab = createVoiceLab(bridge);
    const disconnect = lab.connect();
    await lab.listen();
    const [id] = bridge.startCapture.mock.calls[0]!;
    emit({ operationId: id, sequence: 1, kind: 'capture.started' });
    emit({ operationId: id, sequence: 2, kind: 'capture.partial', text: 'An index' });
    expect(lab.getSnapshot().caption).toEqual({ text: 'An index', final: false });
    await lab.finish();
    expect(bridge.finishCapture).toHaveBeenCalledWith(id);
    expect(bridge.play).not.toHaveBeenCalled();
    emit({ operationId: id, sequence: 3, kind: 'capture.final', text: 'An index can help reads.' });
    await vi.waitFor(() => expect(bridge.play).toHaveBeenCalledTimes(1));
    expect(lab.getSnapshot().caption).toEqual({ text: 'An index can help reads.', final: true });
    const [replyId] = bridge.play.mock.calls[0]!;
    expect(replyId).not.toBe(id);
    disconnect();
    expect(bridge.stop).toHaveBeenCalledWith(replyId);
    expect(lab.getSnapshot()).toMatchObject({ phase: 'idle', caption: null, reply: null });
  });

  it('cancels the reply stream before it can enqueue audio', async () => {
    const { bridge, emit } = fakeBridge();
    let signal: AbortSignal | undefined;
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    const provider: TextGenerationPort = {
      async *stream(request, abort) {
        signal = abort;
        await wait;
        yield {
          request_id: request.request_id,
          generation: request.generation,
          sequence: 0,
          payload: { type: 'text.delta', text: 'This should not be played.' },
        };
        yield {
          request_id: request.request_id,
          generation: request.generation,
          sequence: 1,
          payload: { type: 'response.completed' },
        };
      },
    };
    const lab = createVoiceLab(bridge, provider);
    const disconnect = lab.connect();
    await lab.listen();
    const [id] = bridge.startCapture.mock.calls[0]!;
    emit({ operationId: id, sequence: 1, kind: 'capture.final', text: 'Test turn.' });
    expect(lab.getSnapshot().phase).toBe('responding');
    await lab.stop();
    expect(signal?.aborted).toBe(true);
    release();
    // Let the blocked generator deliver the late chunk and completion before checking the bridge.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(bridge.play).not.toHaveBeenCalled();
    disconnect();
  });
});
