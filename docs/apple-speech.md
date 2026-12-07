# Apple speech settings

Open **Settings → Recognition → Apple** or **Settings → Voice → Apple** to
configure on-device speech. Apple language, model, and voice choices save
automatically in device preferences and survive a cold launch. Resetting all
Dialent data clears these preferences.

## Recognition

- **Automatic** uses Apple’s newer SpeechTranscriber model when it is supported
  and installed for the selected language. Otherwise it uses the existing
  on-device SFSpeechRecognizer path when supported.
- **Apple Advanced** uses SpeechAnalyzer and SpeechTranscriber on iOS 26 or later.
  The screen checks device and locale support, reports model availability, and
  offers an explicit download from Apple. Selecting this engine without its
  model prevents capture and explains how to download it.
- **Apple Standard** retains the on-device recognizer for supported older devices
  and languages. `requiresOnDeviceRecognition` remains enabled; there is no
  server-recognition fallback.
- The language picker lists locales supported by the available Apple APIs. A local
  test displays recognized words without saving them or making a provider request.
  Microphone and speech permissions are requested only on user action.

Model downloads use Apple’s AssetInventory, report progress, and can be cancelled.
Dialent cancels its request when the screen loses focus or the app backgrounds. Apple
manages downloaded models and updates; Dialent does not copy assets into its
library. Downloading a model does not upload microphone audio.

Advanced capture converts microphone PCM to the analyzer’s supported format and
feeds a bounded stream. Revised results replace overlapping hypotheses; final text
includes finalized segments after input drains. Existing capture duration, text
length, cancellation, and operation-generation guards remain in effect.
Backgrounding, audio interruption, and route changes stop capture without
resuming it automatically.

## Voice

- Builds with the Phonon model offer **Phonon · Maeve** under **Voice engine** on
  iOS 18 or later. Selecting it prepares the British English voice on this iPhone
  and saves the choice after the model loads. **Preview selected voice** and
  spoken conversations use that voice. Returning to **Apple** restores the
  previously selected Apple voice and accent. Recognition has its own setting.
- Phonon uses the CPU for local playback, including in an active conversation
  with the screen locked. Its transcript follows completed sentences. The
  speaking-speed setting applies to both engines.
- Lists installed Apple voices across all accents of the selected language, with
  Standard, Enhanced, or Premium quality labels and a language/accent description.
  For example, British English voices are visible while American English is
  selected. Choosing a specific voice saves its identifier and locale together;
  recognition language stays independent. Novelty and Personal Voice options are excluded.
- **Automatic · best available** prefers Premium, then Enhanced, then Standard.
  This automatic choice matches the selected language and accent. When quality is
  equal, it keeps the system’s preferred matching voice if present.
  A specific installed voice can also be selected. If it is later removed,
  playback uses the best available matching voice and explains the fallback.
- **Slower**, **Normal**, and **Faster** use 0.85×, 1×, and 1.15× the system’s normal
  speaking rate for previews and subsequent app speech.
- **Preview selected voice** speaks an authored sample locally. It does not use
  the microphone or call the configured AI endpoint. Leaving the screen,
  backgrounding, or explicitly stopping cancels the preview.
- Spoken replies have no character cap in playback. The 90-second playback
  watchdog resets on speech progress, allowing longer replies to finish while
  still stopping stalled synthesis. The model's requested output token limit
  and existing session-duration rules remain in force.
- More voices must be downloaded in iPhone Settings under Accessibility → Read &
  Speak → Voices (Spoken Content on older systems). Return to Dialent or tap
  **Refresh installed voices** afterward.
- Refresh reads the native inventory again, shows a progress state, and reports
  how many voices for the language are exposed, including Enhanced/Premium counts.
  The list also refreshes on returning to the app and on Apple’s available-voices
  notification. Refreshing preserves the saved voice and does not request a download.

Only voices exposed by Apple’s public synthesis API are offered. This feature
does not promise access to Siri’s separate expressive voice engine.

Speech preferences and downloads use the existing foreground coordinator. End
an open conversation before changing preferences or testing speech. Dictation and
playback across the app use the same native choices. Web previews show navigation
and a native-build explanation, without simulating device speech capabilities.

## Automatic conversation turns

During a conversation, Dialent listens again after the partner finishes speaking.
After recognized speech, about **1.5 seconds of quiet** finishes capture and sends
the finalized turn. Resumed microphone activity or new recognized words resets the
pause window. Silence before any recognized words never submits a request.
**Send now** finishes immediately; **Interrupt**, **Mute**, **Pause**, and ending
the session retain their existing local controls. Unmuting while waiting for the
user starts listening again. The active conversation keeps the microphone running
while unmuted so the next turn can begin with the phone locked. During partner
playback and inference, microphone frames are discarded and recognition is idle.

Both Standard and Advanced use the same native audio-level detector, gated by
nonempty recognition. It adapts to the background level and treats louder audio
as a reason to wait, so a noisy room can require **Send now**. Detection is local;
only finalized text goes to the configured endpoint. The 1.5-second window is
before finalization and inference, not the full delay until the partner speaks.
The 45-second bound for a single capture and the session-duration limits still
apply. When a capture ends without recognized words after waiting, the app
starts a fresh listening turn without sending a request.

Standard recognition may finalize individual phrases early. Dialent preserves
those phrases and replaces the recognition task while keeping the microphone
running, so a continuation inside the pause window remains part of the same turn.
Partial results alone never count as a completed turn. Capture generations and
cleanup discard queued activity and recognition callbacks after mute, pause,
audio interruption, or end. Setup dictation, Recognition tests, and Voice Lab
keep their explicit capture behavior and stop on backgrounding.

Apple's [SpeechDetector documentation](https://developer.apple.com/documentation/speech/speechdetector)
currently limits its reported results to error handling and requires a newer
transcriber alongside it. Turn handoff therefore does not depend on that module
producing speech-ended events.

Native deterministic checks can be run on macOS with:

```sh
swiftc -module-cache-path /tmp/repartee-turn-cache modules/repartee-voice/ios/TurnDetection.swift tests/native/turn-detection.swift -o /tmp/repartee-turn-check
/tmp/repartee-turn-check
```

## References

- [SpeechTranscriber](https://developer.apple.com/documentation/speech/speechtranscriber)
- [SpeechAnalyzer](https://developer.apple.com/documentation/speech/speechanalyzer)
- [AssetInventory](https://developer.apple.com/documentation/speech/assetinventory)
- [Synthesis voices](https://developer.apple.com/documentation/avfaudio/avspeechsynthesisvoice)
- [Voice availability changes](https://developer.apple.com/documentation/avfaudio/avspeechsynthesizer/availablevoicesdidchangenotification)
- [Voice quality](https://developer.apple.com/documentation/avfaudio/avspeechsynthesisvoicequality)
