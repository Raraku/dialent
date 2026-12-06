# Technical architecture

This describes the target architecture. See [development evidence](development.md) for the local library, assisted drafting, and practice paths running in the iOS simulator. The React Native and Expo app stores data locally and calls one user-configured OpenAI-compatible endpoint directly. [Phase 1 decisions](phase-1-decisions.md) contains the provider scope, cost boundary, and feasibility gates.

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
    App -->|Opt-in managed requests| Managed[Go credit service]
    Managed --> Hosted[OpenRouter, Soniox, ElevenLabs]
    Billing[RevenueCat] -->|Purchase webhooks| Managed
    App --> DB[(On-device SQLite)]
    App --> Keys[SecureStore credentials]
    App --> Reminders[Local notifications]
```

The phone owns the library and application state. The optional Go service authenticates Apple accounts, records RevenueCat purchases, and charges credits for managed OpenRouter, Soniox, and ElevenLabs requests. Local Apple speech and personally configured providers work without a Dialent account. See the [backend setup](../backend/README.md).

## Local data and credentials

SQLite is the source of truth for agents, revisions, notes, structured drafts, session metadata, recaps, memory, and reminders. Raw text turns are persisted only under the transcript preference captured at interaction start. In-memory speech buffers, partial captions, and transient context never enter general persisted state. See [data model](data-model.md).

Startup migrates the schema, reconciles interrupted sessions, and validates restored records in one transaction. If opening fails, SQLite rolls back the changes and the app offers **Try again** against the existing library.

SQLite holds the connection settings and the reference to the active credential. SecureStore binds the key to the origin and settings revision. On replacement, the app stages the new key before switching the SQLite reference, then removes the superseded key. The existing connection survives a failed replacement. On upgrade, an existing database allows the app to migrate its legacy Keychain record. A fresh database clears orphaned Keychain entries. Disconnect and reset invalidate the settings before clearing credentials. [Phase 1 storage decisions](phase-1-decisions.md)

Local does not mean encrypted by SQLite itself. Use the platform sandbox/data-protection facilities, appropriate device-bound secret storage, and verified backup exclusions; do not advertise application-level database encryption until implemented and verified. No app-level encryption or biometric lock is promised by this specification. Explain that there is no cloud recovery and that losing local data loses saved agents.

## Inference adapter contract

Use one configuration for setup, conversation, recaps, and memory. A running interaction snapshots its configuration revision and model. Apply endpoint/model edits only after the current setup/practice interaction and generation requests have ended or been explicitly cancelled. Preserve its saved draft/records and stop audio before applying the change. Retrying old work after an endpoint change requires showing the new destination before sending its context. Credits & providers selects the managed model or the saved personal endpoint. The managed endpoint requires a Dialent session. Provider selection is explicit.

Saving or testing an endpoint keeps its configuration available locally. Drafts, practice, and recaps require separate permission for the exact saved URL. The configured provider checks permission when resolved and again before dispatch. The synthetic connection probe can run with permission off. Revoking permission cancels foreground work and keeps the endpoint and key saved.

Firecrawl is an optional provider for web search during practice. Its opt-in is stored in SQLite and its key is stored separately in Keychain. A compatible model can request one search per reply to a user turn. Repartee sends a short query to Firecrawl’s search endpoint, then passes up to three result snippets to the text model. The request that offers search uses JSON. The follow-up uses the connection’s streaming preference. Cancelling the practice reply aborts both requests and the search. [Firecrawl Search API](https://docs.firecrawl.dev/api-reference/endpoint/search)

The global OpenRouter connection can opt in to hosted web search and fetch. Consent lives with the saved endpoint and requires its own saved credential. The practice adapter offers up to one Exa search and one OpenRouter page fetch in a single Chat Completions request using the endpoint’s streaming preference. OpenRouter handles the tool calls and uses the saved OpenRouter API key for the request. When both web options are enabled for that connection, practice uses the OpenRouter tools. [OpenRouter web search](https://openrouter.ai/docs/guides/features/server-tools/web-search), [OpenRouter web fetch](https://openrouter.ai/docs/guides/features/server-tools/web-fetch)

| Capability | Required handling |
| --- | --- |
| Text generation | One OpenAI-compatible Chat Completions text adapter, with OpenAI as the default base URL. |
| Streaming | Normalize text deltas, completion, error, and usage. Permit nonstreaming text endpoints with a visible latency limitation; do not mistake partial output for a completed structured result. |
| Structured output | Validate the result locally. With JSON prompting, drafting uses an explicit retry and recap generation can make one bounded repair attempt. |
| Model selection | Manual model ID; model discovery is deferred. |
| Cancellation | Abort locally, stop queued speech, invalidate the request generation, and ignore late events. Remote cancellation/billing termination is not guaranteed. |
| Context | Assemble explicit text history within a known/configured budget. No dependency on hosted conversation storage. |
| Usage and limits | Normalize available usage; unsupported metrics remain unknown. Apply only parameters supported by the selected connection/model. |

The singleton configuration contains an HTTPS base URL, model ID, credential if required, and a tested capability profile. Default the URL to `https://api.openai.com/v1`; keep editing it under Advanced. Define base URL normalization once: a URL ending in `/v1` receives `/chat/completions`, without duplicating `/v1`. Keep model IDs opaque. No arbitrary custom headers in the first contract.

Do not send keys in URLs or logs. Reject URL credentials, insecure remote URLs, and cross-origin redirects; bind secrets to the configured origin. A user-triggered synthetic connection test precedes sending personal content. Show capability failures explicitly instead of claiming every OpenAI-compatible service supports audio, schema output, or every parameter. Unauthenticated HTTPS endpoints can omit the key; LAN HTTP support is deferred.

On iOS, Expo fetch uses an ephemeral session without an HTTP cache, cookie storage, or URL credential storage. Startup clears the app’s previous shared HTTP cache, including the cache database and sidecars. Inference requires the native transport and successful cleanup. An older development client needs a new native build before it can run inference with the current JavaScript.

Normalize permission/authentication failure, unavailable model, unsupported parameters, provider context limits, quota/rate limits, timeout, malformed output, and network loss. Map known provider error codes to fixed user-facing messages. Use fixed hints for known rejected settings. Avoid automatic retry after an ambiguous completion because it can duplicate charges. Local result commits are idempotent even when a provider lacks request idempotency. Mock responses and failure fixtures require no real credentials in development or CI.

## Agent creation and prompt compilation

A setup guide receives the goal, current draft, optional notes, and necessary recent dialogue. It proposes structured fields and at most one material next question. Validate schema, required area/objective, field provenance, and consistency locally. A model readiness flag cannot activate an agent.

Compile the accepted brief with application-owned templates. Keep notes and memory as delimited reference material. Save the exact compiled instructions, brief, compact provenance, template and renderer versions, and configured drafting model ID when an AI proposal contributed. Hash the UTF-8 bytes of the compiled instructions with SHA-256 and verify the fingerprint before using a saved prompt. Migration fingerprints the existing prompt and leaves unknown model IDs and dates empty. Compilation itself requires no additional inference call. [Agent creation](agent-creation.md), [creation contract](creation-contract.md)

Practice sends today’s setup, optional notes and session attachments, compatible saved preferences, saved context notes, and eligible recap summaries as a separate JSON context message with the user role. System instructions contain the accepted prompt and app rules. The model receives a catalog for saved agent attachments and can call `read_agent_attachment` to request a bounded passage from that agent’s files. The follow-up request containing passage text omits web tools. After an explicit save request in finalized user speech, the endpoint can call `save_context` to create one short local note for the selected agent. The app validates the completed call, checks its live session and turn, and confirms the result from local storage. Recap validation checks citation IDs and roles and rejects common forms of user scoring, but it cannot verify every paraphrase against its source. [Chat Completions function calling](https://developers.openai.com/api/docs/guides/function-calling?api-mode=chat)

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
6. On network loss, pause practice. Resume checks audio readiness, the original endpoint and model, and the session’s saved context. A pending resume check is cancelled if the app leaves the foreground. The next finalized turn starts a new request generation with available context.
7. An active iOS practice conversation keeps the same audio session through backgrounding and device lock. It prepares the configured provider credentials in memory at start or explicit resume, then releases them on pause or end. The microphone stays active while unmuted and passes audio to recognition only during the user's turn. App visibility and hardware proximity inform each reply, and all replies work without a screen. Calls, route interruptions, and leaving the conversation screen stop audio and require explicit resume. Setup dictation and audio previews stop on backgrounding. [Apple audio session categories](https://developer.apple.com/documentation/avfaudio/avaudiosession/category-swift.struct/playandrecord) · [AppState](https://reactnative.dev/docs/appstate).
8. On end, drain final events for a bounded window, freeze the source revision and coverage, mark the session terminal, and attempt a recap independently of the screen. If the user ends during failed recovery, record an interruption and leave recap generation to an explicit retry when an eligible source exists.
9. A process restart marks nonterminal sessions interrupted. Metadata and opted-in finalized turns survive; unsaved speech and in-memory-only transcripts cannot be recovered.

If a session close fails to save, audio stays stopped and the app offers **Retry saving session**. The retry uses the frozen recap source, end time, and active duration from the first save attempt.

The local coordinator gives one foreground task at a time access to speech capture, playback, inference, or connection changes. Cancelled capture and playback release the reservation after the native stop settles. A busy recap remains available for explicit retry when its source is still eligible. App termination can leave a remote request finishing. Session context is reconstructed from local data.

## Limits and measurements

Current output limits per request are 2,048 tokens for connection tests, 4,096 for
spoken practice and Voice Lab, 16,384 for agent creation and AI edits, and 4,096 for
recaps. The adapter and local usage ledger accept output limits up to 16,384 tokens.
AI replies have no separate total character cap, including agent drafts and edits,
recaps, and connection tests. Each request uses its output token limit. Structured
field validation still applies to agent briefs and recaps, and the transport
rejects response bodies over 512 KiB. Requests are limited to 12,000 input
characters; longer assistant turns may fall out of the next request's bounded
history without shortening their playback or saved transcript.

The former 1,000-character spoken-reply check could reject a reply using far fewer
than 2,048 tokens. A character-limit failure reported a text-size error; an output
token-limit error means the endpoint returned `finish_reason: "length"`. Token
counts alone do not distinguish these cases. Check the request's status/code in
AI usage and diagnostics. Native playback now times out after 90 seconds without
progress rather than 90 seconds of total speech, so a longer progressing reply
can finish. User capture remains bounded at 4,000 characters.

These are engineering starting points, not measured results or billing guarantees.

| Limit or target | Starting point |
| --- | --- |
| Suggested practice duration | 5, 10, or 15 active minutes; default 10. |
| Hard duration | 20 active minutes; 30 minutes total; pause/disconnect expiry after five minutes. Enforced locally and reconciled on resume. |
| Spoken setup | Five active minutes per interaction, then offer review or resume. Aim for one to three useful follow-ups. |
| Concurrency | One setup/practice interaction; serialize recap/memory inference with interactive work to avoid hidden parallel usage. |
| Input sizes | Name 120, area 500, objective 2,000, notes 20,000 characters; also enforce per-model context budgets. No silent truncation. |
| Context | Reserve space for output; bounded notes, memory, and recent turns. Compact transient older turns only with preserved constraints; otherwise offer wrap-up. |
| Requests | Use explicit timeouts and cancellation. Drafting sends one request per action. Recap validation can request one repair. Retry ambiguous network failures only on user action. Numeric token and time limits per adapter follow Phase 04. |
| Response latency | Initial target: median under two seconds, p95 under four seconds from end of speech to first audible response on the reference setup. Measure recognition delay separately. |
| Interruption | Target local playback stop within 250 ms of explicit action. |
| Recap | Target within 15 seconds on the reference setup; leaving its screen is allowed. No background completion guarantee. |

Latency depends on the user's endpoint/model and network. Phase 04 records reference conditions, actual usage/prices when known, and any justified target adjustment. Request count, context/output bounds where supported, and duration limits reduce usage; they cannot guarantee a monetary ceiling. Do not invent prices for arbitrary endpoints.

## Recaps, memory, and foreground work

Generation runs in the app while it is foregrounded. Draft and recap jobs watch their source revisions from credential lookup through response validation. Deleting or superseding the source aborts its request. A memory reset cancels in-flight recap work from the previous epoch. The store checks source revisions again before applying results. A retry after restart requires retained source turns.

With transcripts off, recap source is RAM-only and has a bounded lifetime: until success, explicit dismissal, process death, or five minutes after session end. Backgrounding cancels the request; offer retry on return only if the source still exists within that lifetime. Clear it after success. Do not persist a retry payload or runtime prompt containing those turns. With transcripts on, failed recaps can be retried from saved turns after restart; no hidden automatic startup charges.

Validate recap evidence against available finalized/delivered turns before saving. Without retained turns, save paraphrased recap content, source revision/coverage metadata, and no transcript links or exact quotations. With retained turns, optional citations can navigate to them. Memory is a bounded summary of eligible saved recaps, so it survives without raw transcripts. Neither recap nor memory can change the accepted agent brief.

Deletion/reset cancels affected requests and invalidates pending commits. Remove dependent memory and derived context copies, then rebuild from remaining eligible recaps when the user next requests continuity. Avoid storing full per-session runtime contexts: keep immutable brief/notes references and hashes, while memory and transient turn context stay bounded and replaceable.

## Reminders, privacy, and diagnostics

Schedule one local notification per opted-in agent; reconcile on startup/foreground, completed sessions, and settings changes. Keep generic notification text and an occurrence key to prevent duplicates. No notification starts audio. See [data model](data-model.md) for cadence/time-zone rules. [Expo Notifications](https://docs.expo.dev/versions/latest/sdk/notifications/).

No operator-hosted analytics or content collection is required. Keep bounded local diagnostics with event type, latency, status, and reported usage, excluding keys, endpoint query strings, goals, notes, prompts, and turns. User-initiated diagnostic sharing, if added, needs a preview; do not silently upload logs or crash content.

**AI usage and diagnostics** shows the most recent 100 HTTP attempts. It adds the input and output counts the endpoint supplied and counts missing metrics separately. A recorded reply status describes transport and text completion. Structured draft or recap validation happens afterward. Requested output limits describe the request sent, while billed cost remains unknown in Repartee.

Settings must distinguish disconnecting a provider, deleting a transcript, resetting memory, deleting an agent/session, and deleting all local data. Disconnecting a provider clears its credentials and cancels its work but preserves agents. Local deletion does not imply provider-side erasure. Processing/retention disclosure belongs to the configured endpoint; custom services cannot inherit another provider's privacy promises.

Validation covers real-device speech, direct HTTP streaming/cancellation, capability failures, no raw persistence with transcripts off, crash recovery, reviewed-revision activation, cross-agent isolation, memory reset/deletion races, reminders, offline local reads/edits, credential removal, and backup behavior. Live inference and physical-device audio tests have not been performed. Source/domain/browser checks and JS bundle export results are recorded in [development](development.md); native install remains open.
