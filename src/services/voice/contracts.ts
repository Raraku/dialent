export type Permission = 'undetermined' | 'granted' | 'denied' | 'restricted';

export type VoiceCapabilities = {
  locale: string;
  localRecognition: boolean;
  recognizerAvailable: boolean;
  speechPermission: Permission;
  microphonePermission: Permission;
  playbackAvailable: boolean;
  simulator: boolean;
  recognitionEngine?: 'advanced' | 'standard' | 'unavailable';
  recognitionNeedsDownload?: boolean;
};

type VoiceOperationEvent = { operationId: string; sequence: number } & (
  | { kind: 'capture.started' | 'capture.draining' | 'playback.started' | 'playback.finished' }
  | { kind: 'capture.partial' | 'capture.final'; text: string }
  | { kind: 'playback.progress'; offset: number }
  | { kind: 'stopped' | 'error'; detail: string }
);

export type VoiceEvent = VoiceOperationEvent | { kind: 'audio.interrupted' };

export interface VoiceBridge {
  capabilities(): Promise<VoiceCapabilities>;
  requestPermissions(): Promise<VoiceCapabilities>;
  startCapture(operationId: string): Promise<void>;
  startConversationCapture?(operationId: string): Promise<void>;
  finishCapture(operationId: string): Promise<void>;
  play(operationId: string, text: string): Promise<void>;
  stop(operationId: string): Promise<void>;
  addListener(name: 'onVoiceEvent', listener: (event: VoiceEvent) => void): { remove(): void };
}
