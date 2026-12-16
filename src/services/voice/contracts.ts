export type Permission = 'undetermined' | 'granted' | 'denied' | 'restricted';

export type ComparisonVoice = 'martha' | 'phonon';
export type PlaybackEngine = 'apple' | 'phonon';
export type ComparisonMeasurement = {
  elapsedMs: number;
  requestedInBackground: boolean;
  renderedInBackground: boolean;
};

export type VoiceCapabilities = {
  locale: string;
  localRecognition: boolean;
  recognizerAvailable: boolean;
  speechPermission: Permission;
  microphonePermission: Permission;
  playbackAvailable: boolean;
  playbackEngine?: PlaybackEngine;
  simulator: boolean;
  recognitionEngine?: 'advanced' | 'standard' | 'unavailable';
  recognitionNeedsDownload?: boolean;
  recognitionSource?: 'apple' | 'cloud';
  recognitionIssue?: string;
  playbackIssue?: string;
  comparison?: { martha: string | null; phonon: 'unavailable' | 'unprepared' | 'ready' };
};

type VoiceOperationEvent = { operationId: string; sequence: number } & (
  | {
      kind: 'capture.started' | 'capture.draining' | 'capture.silence' | 'playback.finished';
    }
  | { kind: 'playback.started'; comparison?: ComparisonMeasurement }
  | { kind: 'capture.partial' | 'capture.final'; text: string }
  | { kind: 'playback.progress'; offset: number }
  | {
      kind: 'stopped' | 'error';
      detail: string;
      code?: 'insufficient_credits' | 'managed_account_required';
    }
);

export type VoiceEvent =
  | VoiceOperationEvent
  | { kind: 'audio.interrupted' }
  | { kind: 'conversation.proximity'; conversationId: string; covered: boolean };

export interface VoiceBridge {
  capabilities(): Promise<VoiceCapabilities>;
  requestPermissions(): Promise<VoiceCapabilities>;
  startConversationAudio?(id: string, muted: boolean, duration: number): Promise<void>;
  stopConversationAudio?(id: string): Promise<void>;
  setConversationMuted?(id: string, muted: boolean): Promise<void>;
  startCapture(operationId: string): Promise<void>;
  startConversationCapture?(operationId: string, conversationId?: string): Promise<void>;
  finishCapture(operationId: string): Promise<void>;
  play(operationId: string, text: string, conversationId?: string): Promise<void>;
  preparePhonon?(operationId: string): Promise<void>;
  playComparison?(
    operationId: string,
    text: string,
    voice: ComparisonVoice,
    lockScreen: boolean,
  ): Promise<void>;
  releasePhonon?(): Promise<void>;
  stop(operationId: string): Promise<void>;
  addListener(name: 'onVoiceEvent', listener: (event: VoiceEvent) => void): { remove(): void };
}
