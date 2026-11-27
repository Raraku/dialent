import type { VoiceCapabilities } from './contracts';

export function recognitionReadiness(capabilities: VoiceCapabilities | null): string | null {
  if (!capabilities) return 'Voice is unavailable in this build.';
  if (capabilities.recognitionNeedsDownload)
    return 'Download the Apple model in Recognition settings before starting.';
  if (!capabilities.localRecognition)
    return 'On-device speech recognition is unavailable for the selected language. The microphone stays off.';
  if (
    [capabilities.microphonePermission, capabilities.speechPermission].some(
      (permission) => permission === 'denied' || permission === 'restricted',
    )
  )
    return 'Microphone or speech recognition access is disabled.';
  if (
    capabilities.microphonePermission !== 'granted' ||
    capabilities.speechPermission !== 'granted'
  )
    return 'Allow microphone and speech recognition access to start.';
  if (!capabilities.recognizerAvailable)
    return 'On-device speech recognition is temporarily unavailable.';
  return null;
}

export function voiceReadiness(capabilities: VoiceCapabilities | null): string | null {
  return (
    recognitionReadiness(capabilities) ??
    (capabilities?.playbackAvailable
      ? null
      : 'An installed playback voice is required for practice.')
  );
}
