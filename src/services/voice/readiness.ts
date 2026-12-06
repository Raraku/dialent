import type { VoiceCapabilities } from './contracts';

export function recognitionPermissions(capabilities: VoiceCapabilities) {
  return capabilities.recognitionSource === 'cloud'
    ? [capabilities.microphonePermission]
    : [capabilities.microphonePermission, capabilities.speechPermission];
}

export function recognitionReadiness(capabilities: VoiceCapabilities | null): string | null {
  if (!capabilities) return 'Voice is unavailable in this build.';
  if (capabilities.recognitionIssue) return capabilities.recognitionIssue;
  if (capabilities.recognitionSource === 'cloud') {
    if (capabilities.microphonePermission === 'granted') return null;
    return capabilities.microphonePermission === 'undetermined'
      ? 'Allow microphone access to start.'
      : 'Microphone access is disabled.';
  }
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
    capabilities?.playbackIssue ??
    (capabilities?.playbackAvailable
      ? null
      : 'An installed playback voice is required for practice.')
  );
}
