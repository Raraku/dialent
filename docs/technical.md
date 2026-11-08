# Technical architecture

Phase 1 baseline, 8 November 2026. This describes the target architecture. Phase 3 now implements a fixture-based client foundation; persistence, inference, and speech are still pending. See [development evidence](development.md). React Native/Expo and open-source development are confirmed. The app stores data locally and calls one user-configured OpenAI-compatible endpoint directly. Other provider integrations and account authorization are deferred. [Phase 1 decisions](phase-1-decisions.md) contains the provider research, cost boundary, and outstanding feasibility gates.

## Client foundation and boundaries

Use TypeScript, Expo, React Native, and Expo Router. Keep domain logic outside route components. Phase 03 pins the installed versions in package.json/package-lock.json. Use development builds for native speech integration and validate on physical iPhones. Expo Go alone is not the validation environment. [Expo Router](https://docs.expo.dev/router/introduction/), [Development builds](https://docs.expo.dev/develop/development-builds/introduction/).

| Module | Responsibility |
| --- | --- |
| Agents and creation | Goal discovery, structured drafts, reviewed revisions, local prompt compilation, notes. |
| Local repositories | SQLite transactions, migrations, queries, retention, deletion, and revision checks. |
| AI connection | One endpoint configuration, secure key reference, capability checks, and one OpenAI-compatible text adapter. |
| Session controller | Foreground lifecycle, audio state, turn ordering, cancellation, timers, and transient context. |
| Speech adapter | Local recognition, speech synthesis, capture/playback controls, and delivery events. |
| Generation coordinator | Foreground drafting, recaps, and compact memory, with bounded retries and source checks. |
| History and reminders | Saved session metadata/recaps, optional transcripts, local notification scheduling. |
| Settings and data controls | Provider configuration, transcript preference, permissions, deletion, and full local reset. |

```mermaid
flowchart LR
    Speech[On-device speech recognition] -->|Finalized text| App[Expo app and session controller]
    App -->|Required text context| Model[User-selected inference endpoint]
    Model -->|Generated text| App
    App --> TTS[Native speech synthesis]
    App --> DB[(On-device SQLite)]
    App --> Keys[SecureStore credentials]
    App --> Reminders[Local notifications]
```

There is no Repartee backend, account service, hosted database, inference relay, or server worker. The phone owns application state; the provider performs inference. This removes operator infrastructure costs, but model usage can still incur charges to the user. Cloud sync, remote recovery, hosted analytics, and bundled inference credits are deferred.

## Local data and credentials

SQLite is the source of truth for agents, revisions, notes, structured drafts, session metadata, recaps, memory, and reminders. Raw text turns are persisted only under the transcript preference captured at interaction start. In-memory speech buffers, partial captions, and transient context never enter general persisted state. See [data model](data-model.md).

Store the API key in SecureStore, with non-secret metadata and an opaque reference in SQLite. Changing the endpoint origin clears the old key and requires a key for the new origin. Clear stale secure entries when the corresponding local installation metadata is absent. A failed secure write must not leave a connection presented as usable. Remove credentials explicitly on disconnect/reset. See the storage references in [Phase 1 decisions](phase-1-decisions.md).

Local does not mean encrypted by SQLite itself. Use the platform sandbox/data-protection facilities, appropriate device-bound secret storage, and verified backup exclusions; do not advertise application-level database encryption until implemented and verified. No app-level encryption or biometric lock is promised by this specification. Explain that there is no cloud recovery and that losing local data loses saved agents.

## Inference adapter contract

Use one configuration for setup, conversation, recaps, and memory. A running interaction snapshots its configuration revision and model. Apply endpoint/model edits only after the current setup/practice interaction and generation requests have ended or been explicitly cancelled. Preserve its saved draft/records and stop audio before applying the change. Retrying old work after an endpoint change requires showing the new destination before sending its context. There is no provider registry, connection picker, account authorization, or automatic fallback.

| Capability | Required handling |
| --- | --- |
| Text generation | One OpenAI-compatible Chat Completions text adapter, with OpenAI as the default base URL. |
| Streaming | Normalize text deltas, completion, error, and usage. Permit nonstreaming text endpoints with a visible latency limitation; do not mistake partial output for a completed structured result. |
| Structured output | Use a provider-supported schema mode when available, otherwise JSON prompting with local schema validation and one repair attempt. |
| Model selection | Manual model ID; model discovery is deferred. |
| Cancellation | Abort locally, stop queued speech, invalidate the request generation, and ignore late events. Remote cancellation/billing termination is not guaranteed. |
| Context | Assemble explicit text history within a known/configured budget. No dependency on hosted conversation storage. |
| Usage and limits | Normalize available usage; unsupported metrics remain unknown. Apply only parameters supported by the selected connection/model. |

The singleton configuration contains an HTTPS base URL, model ID, credential if required, and a tested capability profile. Default the URL to `https://api.openai.com/v1`; keep editing it under Advanced. Define base URL normalization once: a URL ending in `/v1` receives `/chat/completions`, without duplicating `/v1`. Keep model IDs opaque. No arbitrary custom headers in the first contract.

Do not send keys in URLs or logs. Reject URL credentials, insecure remote URLs, and cross-origin redirects; bind secrets to the configured origin. A user-triggered synthetic connection test precedes sending personal content. Show capability failures explicitly instead of claiming every OpenAI-compatible service supports audio, schema output, or every parameter. Unauthenticated HTTPS endpoints can omit the key; LAN HTTP support is deferred.

Normalize permission/authentication failure, unavailable model, unsupported parameter, quota/rate limit, timeout, malformed output, and network loss. Avoid automatic retry after an ambiguous completion because it can duplicate charges. Local result commits are idempotent even when a provider lacks request idempotency. Mock responses and failure fixtures require no credentials in development or CI.

## Agent creation and prompt compilation

A setup guide receives the goal, current draft, optional notes, and necessary recent dialogue. It proposes structured fields and at most one material next question. Validate schema, required area/objective, field provenance, and consistency locally. A model readiness flag cannot activate an agent.

Compile the accepted brief with application-owned templates. Keep notes and memory as delimited reference material. Save the exact accepted instructions, brief, compact provenance, template/renderer versions, drafting model identifier, and hash. Compilation itself requires no additional inference call. The behavior contract is in [agent creation](agent-creation.md), with schemas and renderer inputs in [creation contract](creation-contract.md).

Review stops capture and drains accepted final speech before presenting a draft revision. Create agent checks that exact revision and atomically saves one agent/configuration in SQLite; repeated activation returns the same result. Stale generation cannot overwrite manual edits or a discarded draft. Editing an agent uses the same flow against its current revision and cannot publish during a practice session.

Persist the current structured draft so it can resume without a full setup transcript. With transcript saving off, provenance stores field origin and concise accepted facts, not the dialogue or raw message quotes. Do not retain dialogue disguised as a generation job or prompt snapshot. With saving on, draft messages are still purged after activation, discard, or expiry. Inactive drafts expire after 30 days when the app next runs cleanup; there is no unattended server expiry job.

## Voice baseline

The first production candidate is on-device recognition, text inference, and native TTS. Speech recognition requires a compatible native module/bridge, permission handling, and a development build. Native speech availability depends on the device, locale, assets, and OS; enforce local recognition and fail clearly if unavailable. Never silently enable cloud transcription. The Apple/Expo evidence and required spike are in [Phase 1](phase-1-decisions.md).

Start with explicit turn controls and explicit interruption. Pause recognition during AI playback to avoid transcribing the app's own voice. Automatic turn detection or interruption is an enhancement only after measurement; the MVP need not provide simultaneous full-duplex speech. Synthesized speech can sound less natural than premium realtime audio; validate usefulness and latency before accepting the approach.

Speech adapter operations: prepare, start/stop recognition, emit partial/final user text, speak bounded text chunks, report playback/delivery, stop all speech, and dispose. The text-generation adapter remains independent. Realtime speech-to-speech and paid transcription/synthesis are deferred, not silently required by BYOK support.

On interruption, stop playback immediately, abort generation, clear queued chunks, and record how much was delivered. Exclude unheard text from future conversational context and recaps; if exact word mapping is unavailable, mark uncertain delivery and omit uncertain quotations. Show generated-but-unheard text as such if retained. Verify silent mode, speaker/Bluetooth routes, callbacks, and cleanup on-device.

## Session lifecycle and recovery

1. Check an active accepted agent, usable provider connection, microphone/speech permissions, local recognition support, and no competing setup/practice interaction.
2. Save session metadata, including brief/notes revision, intention, focus/scenario, connection/model, and transcript-saving choice. Assemble bounded context from that agent only.
3. Begin audio only after the user's start action and successful preparation. Microphone state reflects actual capture.
4. Sequence finalized user turns and streamed assistant responses with local request/connection generations. Persist finalized turns only when saving is enabled; keep partial captions transient.
5. Pause/mute/interrupt/end act locally immediately. Pause stops capture, generation, and playback. Mute stops capture but can let current playback finish.
6. On network loss, stop capture, report unsaved speech, and offer an explicit retry/resume. Never replay a submitted turn automatically. A new generation invalidates old callbacks.
7. Backgrounding, device lock, calls, and route interruptions stop audio and cancel in-flight inference. Foregrounding never resumes capture automatically. Test native events alongside React Native AppState. [AppState](https://reactnative.dev/docs/appstate).
8. On end, drain final events for a bounded window, freeze the source revision/coverage, mark the session terminal, and attempt a recap independently of the screen.
9. A process restart marks nonterminal sessions interrupted. Metadata and opted-in finalized turns survive; unsaved speech and in-memory-only transcripts cannot be recovered.

The app runs one interaction at a time per installation, enforced by a local coordinator. There is no account-wide or cross-device lock. App termination can leave a remote request finishing; no server termination guarantee is possible. Session context is reconstructed from local data, never an assumed resumed audio stream.

## Limits and measurements

These are engineering starting points, not measured results or billing guarantees.

| Limit or target | Starting point |
| --- | --- |
| Suggested practice duration | 5, 10, or 15 active minutes; default 10. |
| Hard duration | 20 active minutes; 30 minutes total; pause/disconnect expiry after five minutes. Enforced locally and reconciled on resume. |
| Spoken setup | Five active minutes per interaction, then offer review or resume. Aim for one to three useful follow-ups. |
| Concurrency | One setup/practice interaction; serialize recap/memory inference with interactive work to avoid hidden parallel usage. |
| Input sizes | Name 120, area 500, objective 2,000, notes 20,000 characters; also enforce per-model context budgets. No silent truncation. |
| Context | Reserve space for output; bounded notes, memory, and recent turns. Compact transient older turns only with preserved constraints; otherwise offer wrap-up. |
| Requests | Explicit timeout/cancellation; one repair attempt for invalid structured output; user-controlled retry after ambiguous network failure. Numeric token/time limits per adapter follow Phase 04. |
| Response latency | Initial target: median under two seconds, p95 under four seconds from end of speech to first audible response on the reference setup. Measure recognition delay separately. |
| Interruption | Target local playback stop within 250 ms of explicit action. |
| Recap | Target within 15 seconds on the reference setup; leaving its screen is allowed. No background completion guarantee. |

Latency depends on the user's endpoint/model and network. Phase 04 records reference conditions, actual usage/prices when known, and any justified target adjustment. Request count, context/output bounds where supported, and duration limits reduce usage; they cannot guarantee a monetary ceiling. Do not invent prices for arbitrary endpoints.

## Recaps, memory, and foreground work

The generation coordinator is an in-app service, not a server worker. Persist small work metadata only when its sources are durable. Validate source revisions, deletion generation, and memory reset boundary immediately before publishing. Missing sources invalidate the work rather than triggering invented results.

With transcripts off, recap source is RAM-only and has a bounded lifetime: until success, explicit dismissal, process death, or five minutes after session end. Backgrounding cancels the request; offer retry on return only if the source still exists within that lifetime. Clear it after success. Do not persist a retry payload or runtime prompt containing those turns. With transcripts on, failed recaps can be retried from saved turns after restart; no hidden automatic startup charges.

Validate recap evidence against available finalized/delivered turns before saving. Without retained turns, save paraphrased recap content, source revision/coverage metadata, and no transcript links or exact quotations. With retained turns, optional citations can navigate to them. Memory is a bounded summary of eligible saved recaps, so it survives without raw transcripts. Neither recap nor memory can change the accepted agent brief.

Deletion/reset cancels affected requests and invalidates pending commits. Remove dependent memory and derived context copies, then rebuild from remaining eligible recaps when the user next requests continuity. Avoid storing full per-session runtime contexts: keep immutable brief/notes references and hashes, while memory and transient turn context stay bounded and replaceable.

## Reminders, privacy, and diagnostics

Schedule one local notification per opted-in agent; reconcile on startup/foreground, completed sessions, and settings changes. Keep generic notification text and an occurrence key to prevent duplicates. No notification starts audio. See [data model](data-model.md) for cadence/time-zone rules. [Expo Notifications](https://docs.expo.dev/versions/latest/sdk/notifications/).

No operator-hosted analytics or content collection is required. Keep bounded local diagnostics with event type, latency, status, and reported usage, excluding keys, endpoint query strings, goals, notes, prompts, and turns. User-initiated diagnostic sharing, if added, needs a preview; do not silently upload logs or crash content.

Settings must distinguish disconnecting a provider, deleting a transcript, resetting memory, deleting an agent/session, and deleting all local data. Disconnecting a provider clears its credentials and cancels its work but preserves agents. Local deletion does not imply provider-side erasure. Processing/retention disclosure belongs to the configured endpoint; custom services cannot inherit another provider's privacy promises.

Validation covers real-device speech, direct HTTP streaming/cancellation, capability failures, no raw persistence with transcripts off, crash recovery, reviewed-revision activation, cross-agent isolation, memory reset/deletion races, reminders, offline local reads/edits, credential removal, and backup behavior. Live inference and physical-device audio tests have not been performed. Source/domain/browser checks and JS bundle export results are recorded in [development](development.md); native install remains open.
