import { describe, expect, it, vi } from 'vitest';
import type { VoiceBridge, VoiceCapabilities, VoiceEvent } from '@/services/voice/contracts';
import { createDraftDictation, draftSpeechLimitMs } from '@/services/voice/draft-dictation';
import { cancelForeground, foregroundBusyMessage, reserveForeground } from '@/services/foreground';

const granted: VoiceCapabilities = {
  locale: 'en-US',
  localRecognition: true,
  recognizerAvailable: true,
  speechPermission: 'granted',
  microphonePermission: 'granted',
  playbackAvailable: false,
  simulator: true,
};

function setup(capabilities = granted) {
  let permitted = true;
  let listener: ((event: VoiceEvent) => void) | undefined;
  const voice = {
    capabilities: vi.fn(async () => capabilities),
    requestPermissions: vi.fn(async () => granted),
    startCapture: vi.fn<VoiceBridge['startCapture']>().mockResolvedValue(undefined),
    finishCapture: vi.fn<VoiceBridge['finishCapture']>().mockResolvedValue(undefined),
    play: vi.fn<VoiceBridge['play']>().mockResolvedValue(undefined),
    stop: vi.fn<VoiceBridge['stop']>().mockResolvedValue(undefined),
    addListener: vi.fn<VoiceBridge['addListener']>().mockImplementation((_event, callback) => {
      listener = callback;
      return {
        remove: () => {
          listener = undefined;
        },
      };
    }),
  } satisfies VoiceBridge;
  const controller = createDraftDictation(voice, () => permitted);
  const disconnect = controller.connect();
  return {
    controller,
    voice,
    emit: (event: VoiceEvent) => listener?.(event),
    active: (value: boolean) => {
      permitted = value;
    },
    disconnect,
  };
}

describe('spoken goal and follow-up input', () => {
  it('keeps foreground work exclusive until dictation cancellation finishes stopping audio', async () => {
    const first = setup();
    const second = setup();
    let confirmStop!: () => void;
    first.voice.stop.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          confirmStop = resolve;
        }),
    );
    await Promise.all([first.controller.refresh(), second.controller.refresh()]);
    const apply = vi.fn();
    const inference = reserveForeground();
    if (!inference) throw new Error('Expected the initial reservation');
    await first.controller.start('goal', apply);
    expect(first.voice.startCapture).not.toHaveBeenCalled();
    expect(first.controller.getSnapshot().error).toBe(foregroundBusyMessage);
    inference();
    await first.controller.start('goal', apply);
    expect(reserveForeground()).toBeNull();
    const cancelled = cancelForeground();
    expect(first.controller.getSnapshot().phase).toBe('stopping');
    await second.controller.start('answer', apply);
    expect(second.voice.startCapture).not.toHaveBeenCalled();
    expect(reserveForeground()).toBeNull();
    const stale = first.voice.startCapture.mock.calls[0]![0];
    first.emit({ kind: 'capture.final', operationId: stale, sequence: 1, text: 'Discard this.' });
    confirmStop();
    await cancelled;
    await second.controller.start('answer', apply);
    expect(second.voice.startCapture).toHaveBeenCalledOnce();
    expect(apply).not.toHaveBeenCalled();
    await second.controller.cancel();
    first.disconnect();
    second.disconnect();
  });

  it('applies a finalized turn once to its selected field and never applies partial speech', async () => {
    const { controller, voice, emit, disconnect } = setup();
    await controller.refresh();
    const apply = vi.fn();
    await controller.start('goal', apply);
    expect(voice.startCapture).toHaveBeenCalledTimes(1);
    const operationId = voice.startCapture.mock.calls[0]![0];
    emit({ kind: 'capture.started', operationId, sequence: 1 });
    emit({ kind: 'capture.partial', operationId, sequence: 2, text: 'A partial goal' });
    expect(controller.getSnapshot()).toMatchObject({
      phase: 'listening',
      partial: 'A partial goal',
    });
    expect(apply).not.toHaveBeenCalled();
    await controller.finish();
    expect(voice.finishCapture).toHaveBeenCalledWith(operationId);
    expect(controller.isBusy()).toBe(true);
    emit({ kind: 'capture.final', operationId, sequence: 3, text: 'Discussing plate tectonics.' });
    emit({ kind: 'capture.final', operationId, sequence: 4, text: 'A duplicate result.' });
    expect(apply).toHaveBeenCalledExactlyOnceWith('Discussing plate tectonics.');
    expect(controller.isBusy()).toBe(false);

    const answer = vi.fn();
    await controller.start('answer', answer);
    const next = voice.startCapture.mock.calls[1]![0];
    emit({ kind: 'capture.final', operationId, sequence: 5, text: 'A late goal.' });
    emit({ kind: 'capture.started', operationId: next, sequence: 1 });
    emit({
      kind: 'capture.final',
      operationId: next,
      sequence: 2,
      text: 'I want to explain them to friends.',
    });
    expect(answer).toHaveBeenCalledExactlyOnceWith('I want to explain them to friends.');
    expect(controller.getSnapshot().feedbackTarget).toBe('answer');
    expect(voice.play).not.toHaveBeenCalled();
    disconnect();
  });

  it('requires explicit authorization and a separate action before opening the microphone', async () => {
    const { controller, voice, disconnect } = setup({
      ...granted,
      microphonePermission: 'undetermined',
      speechPermission: 'undetermined',
    });
    await controller.refresh();
    await controller.start('goal', vi.fn());
    expect(voice.startCapture).not.toHaveBeenCalled();
    expect(voice.requestPermissions).not.toHaveBeenCalled();
    await controller.authorize('goal');
    expect(voice.requestPermissions).toHaveBeenCalledOnce();
    expect(voice.startCapture).not.toHaveBeenCalled();
    await controller.start('goal', vi.fn());
    expect(voice.startCapture).toHaveBeenCalledOnce();
    disconnect();
  });

  it('leaves capture off when permission is denied or on-device recognition is unavailable', async () => {
    for (const unavailable of [
      { ...granted, microphonePermission: 'denied' as const },
      { ...granted, localRecognition: false },
    ]) {
      const { controller, voice, disconnect } = setup(unavailable);
      await controller.refresh();
      await controller.start('goal', vi.fn());
      expect(controller.getSnapshot().error).toBeTruthy();
      expect(voice.startCapture).not.toHaveBeenCalled();
      disconnect();
    }
  });

  it('stops on pause or loss of eligibility and ignores late final text', async () => {
    const { controller, voice, emit, active, disconnect } = setup();
    await controller.refresh();
    const apply = vi.fn();
    await controller.start('goal', apply);
    const first = voice.startCapture.mock.calls[0]![0];
    emit({ kind: 'capture.started', operationId: first, sequence: 1 });
    await controller.cancel();
    emit({ kind: 'capture.final', operationId: first, sequence: 2, text: 'Discarded speech.' });
    expect(voice.stop).toHaveBeenCalledWith(first);
    expect(apply).not.toHaveBeenCalled();

    await controller.start('answer', apply);
    const second = voice.startCapture.mock.calls[1]![0];
    emit({ kind: 'capture.started', operationId: second, sequence: 1 });
    active(false);
    emit({
      kind: 'capture.final',
      operationId: second,
      sequence: 2,
      text: 'Speech after background.',
    });
    expect(voice.stop).toHaveBeenCalledWith(second);
    expect(apply).not.toHaveBeenCalled();
    active(true);
    await vi.waitFor(() => expect(controller.getSnapshot().phase).toBe('idle'));
    expect(voice.startCapture).toHaveBeenCalledTimes(2);
    disconnect();
  });

  it('stops accepting new turns after five active minutes and leaves existing text intact for an overlong result', async () => {
    vi.useFakeTimers();
    try {
      const { controller, voice, emit, disconnect } = setup();
      await controller.refresh();
      const apply = vi.fn();
      await controller.start('goal', apply);
      const id = voice.startCapture.mock.calls[0]![0];
      emit({ kind: 'capture.started', operationId: id, sequence: 1 });
      await vi.advanceTimersByTimeAsync(draftSpeechLimitMs);
      expect(voice.finishCapture).toHaveBeenCalledWith(id);
      emit({ kind: 'capture.final', operationId: id, sequence: 2, text: 'a'.repeat(2001) });
      expect(apply).not.toHaveBeenCalled();
      expect(controller.getSnapshot()).toMatchObject({ phase: 'idle', exhausted: true });
      await controller.start('answer', apply);
      expect(voice.startCapture).toHaveBeenCalledOnce();
      disconnect();
    } finally {
      vi.useRealTimers();
    }
  });
});
