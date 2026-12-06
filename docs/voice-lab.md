# Voice lab

This development-only screen tests Phase 04 with authored replies and an optional user-configured endpoint. Open **Settings → Open voice lab** in the iPhone development build. The regular conversation and agent setup screens remain fixture previews.

## Compare Martha and Phonon

Build the iPhone development client with Phonon’s pinned runtime and English model. Run `bash scripts/prepare-phonon.sh` before `pod install --project-directory=ios` and rebuild. The preparation script verifies the release archives before adding them to the local build. On the iPhone, install the Martha (Enhanced) voice in **Settings → Accessibility → Read & Speak → Voices → English** if Voice Lab reports it missing.

1. In **Voice lab → Compare voices**, tap **Prepare Phonon** once. The app prepares the bundled model locally and selects Maeve, a British English voice. Model preparation is outside the playback timing.
2. Tap **Play Martha** and **Play Phonon** in turn. Both read the same sample. The table records each voice’s most recent completed trial.
3. Tap each **Lock test** button, press the iPhone’s side button during the spoken countdown, and listen for the sample with the screen locked. Unlock after the sample ends to see the time. The app checks that synthesis was requested and first audio was rendered in the background. Use the side button to establish that the phone was actually locked.

Both voices use the same audio player. The clock starts when the sample is requested and stops at its first non-silent frame rendered by the player. It includes synthesis and player startup, and excludes the countdown and output-device latency. Phonon uses the CPU for both trials. Stop, audio interruptions, and leaving Voice Lab cancel the run. Neither trial uses the microphone or the AI endpoint.

## General voice checks

1. Tap **Play sample reply**. Check that the phone speaks the example and reports completion. No microphone permission is needed for playback.
2. Play it again and tap **Interrupt playback** mid-sentence. Check that speech stops and the reply is marked stopped before completion.
3. Tap **Allow voice permissions**. Grant the iOS microphone and speech recognition permissions. The screen reports whether local recognition is available for English (US). If it is unavailable, the microphone stays off.
4. Tap **Start listening**, say “An index can make reads faster,” and tap **Finish speaking**. Check for a final caption and the spoken sample reply. The microphone stops before the reply plays.
5. Leave the screen during capture or playback, then reopen it. Audio should stay off and the previous caption should be gone. Try the same sequence after leaving the app and with your usual audio route.

The [local Expo module](../modules/repartee-voice/ios/ReparteeVoiceModule.swift) uses Apple Speech for capture and AVFoundation for playback. It checks the recognizer’s [local support](https://developer.apple.com/documentation/speech/sfspeechrecognizer/supportsondevicerecognition) and requires local processing on each request. There is no cloud fallback. An explicit Finish closes capture and allows up to three seconds for a final result. Capture is capped at 45 seconds; partial captions are never promoted to final on timeout.

The [lab controller](../src/experiments/voice/lab.ts) defaults to a fixture provider. Interruption invalidates the active operation and response, clears queued playback, and ignores callbacks from older operations. Synthesis completion means the speech engine finished; it does not claim that a user heard every word. Captions and reply state are cleared on leaving the screen. Audio is not saved. The sample buttons make no model requests.

The [integration checks](../tests/integration/voice-lab.test.ts) cover completion, interruption, ordered and stale events, final capture, and cancellation before playback. These exercise the controller with a fake bridge. They do not establish microphone quality, audibility, or support across iPhones and audio routes.

On 9 November 2026, the signed Debug build with the native module installed and launched on an iPhone 18 Pro running iOS 27.2. Metro served the iOS development bundle. The four lab controller tests and nine existing browser flows passed; the user subsequently confirmed playback, interruption, and spoken input worked. Echo, route changes, timing, and other device/OS combinations still need separate checks.

## Optional endpoint test

1. In **Voice Lab → Test an AI endpoint → Connection details**, enter the model ID and a key if the endpoint requires one. Under **Advanced endpoint settings**, the default base URL is `https://api.openai.com/v1`. Use the endpoint's HTTPS base URL, without `/chat/completions`. Changing the base URL clears the key.
2. Tap **Save connection** to keep the settings without calling your endpoint. Alternatively, check the destination and model shown in the lab and tap **Run connection test**. It saves the details, then sends one synthetic text request with a requested 2,048-token output limit. It contains no goal, notes, or spoken text. A successful test confirms that Repartee received readable assistant text. Any wording is accepted. The test also accepts text when the finish marker arrives early, is omitted, or uses a provider-specific value. The result shows how the text arrived and includes usage when reported. It flags when the model reaches the output limit after sending text. If the endpoint responds successfully but the test cannot verify a text reply, it shows **Endpoint reached** with the HTTP status and the reply issue. The provider may charge for the test.
3. After a successful test, choose **Allow sending my text** to enable **Start one connected voice turn**. This sends one final caption and plays the completed reply. The requested output limit is 4,096 tokens, with no separate spoken-reply character cap. Audio and partial captions stay on-device. Regular **Start listening** uses a sample reply.
4. If the endpoint rejects streaming, turn off **Stream replies** and run a new test yourself. If the endpoint uses `max_tokens` instead of `max_completion_tokens`, select **Use legacy token limit**. There is no automatic retry or second request.

SQLite stores the endpoint, model, request settings, and whether those settings passed a test. The API key stays in the iPhone’s Keychain and is available while the phone is unlocked. Reopening the lab or reloading the app restores the connection without an endpoint request. Saving edits resets the tested state. **Disconnect AI endpoint** removes the settings and key from this iPhone. For a connected turn, the provider receives text and handles it under its own policies. The requested token limits can affect usage. [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/)

The [adapter](../src/services/inference/openai-compatible.ts) uses the [OpenAI Chat Completions request contract](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) and [streaming events](https://developers.openai.com/api/reference/resources/chat/subresources/completions/streaming-events). It blocks redirects, omits cookies, bounds input and response size, and cancels requests on a 30-second deadline. It can read assistant text from a later choice if the first contains only reasoning or metadata. In a stream, it follows one choice once text starts. A response must include a completed text choice before it can be spoken. A streamed stop choice followed by a clean close is sufficient, even if the endpoint omits `[DONE]`. Optional usage metadata is not required. The OpenAI origin receives `store: false`; this field does not promise provider-side deletion.

Mock tests cover fragmentation, JSON replies, repeated stop markers in [OpenRouter usage frames](https://openrouter.ai/docs/api_reference/streaming), malformed or incomplete streams, auth/quota/rate/model errors, timeout, redirects, and interruption. An iPhone simulator fixture reproduced the rejection when the first choice held only reasoning and a later choice held the reply. The updated bundle passed both test modes and a streamed conversation against that fixture. Live OpenRouter retesting remains open.

The [connection-store tests](../tests/integration/saved-connection.test.ts) cover reload, clear, failed writes, and overlapping storage operations. This lab record uses a device-only Keychain item; the production database migration and reinstall cleanup remain part of Phase 05.
