# Phase 1: local storage and user-supplied inference

Decision record, 8 November 2026. Updated after the user narrowed the MVP to one OpenAI endpoint; other integrations are deferred. Phase 1 is complete as a scope and architecture exercise. No application code, provider connection, paid inference, or device experiment has been run. Device and provider feasibility remain Phase 04 work.

## Decisions

| Area | Phase 1 outcome |
| --- | --- |
| Product | Preserve goal-first agent creation, a reviewable brief and generated instructions, multiple conversations per agent, Build/Refresh/Prepare, optional pasted notes, and guidance without scoring. |
| Project | Plan an open-source app, as confirmed by the user. Choose the license before publishing code; this decision does not publish the repository. |
| Delivery | Keep iOS first and English as working defaults. Start with local development builds and a small private pilot. The supported iPhone/OS range follows physical-device testing in Phase 04; public distribution is a later gate. |
| Accounts | No Repartee account or sign-in. Connecting an inference provider is separate from owning local agents. |
| Saved data | Save agents, notes, recaps, and compact memory on-device, as confirmed by the user. Save structured drafts, revisions, session metadata, and reminder preferences locally too. |
| Transcripts | Full transcript retention is optional and off by default, for both creation and practice. Live text still supports conversation and recap generation. See the retention rules below. |
| Inference | BYOK: users configure their endpoint, model, and credential. Requests go directly from the phone to that endpoint. Use one OpenAI-compatible text endpoint, API key, and model for every AI feature. Default to the OpenAI API base URL; an editable base URL preserves the earlier BYOK requirement without adding another adapter. |
| Voice | First candidate: on-device speech recognition → user's text model → native speech synthesis. No recurring hosted speech service is required by this design. Feasibility is unproven. |
| Infrastructure | No Repartee API server, hosted database, authentication service, queue worker, inference relay, or cloud sync in the MVP. |
| Reminders | Keep simple opt-in local reminders, off by default. No server push service. |
| Cost | Target $0 recurring Repartee-operated infrastructure and no app-funded inference. Users' provider charges/plan limits and development/distribution expenses are separate. |

This replaces the earlier hosted-account, backend, and mandatory-transcript proposals. Local persistence is necessary for returning to the same agent; hosted user storage is not.

## One AI connection

The MVP has one connection configuration: base URL, API key, and model ID. Use one OpenAI-compatible Chat Completions text adapter for goal discovery, conversations, recaps, and memory. Default the base URL to `https://api.openai.com/v1`; an advanced editable URL preserves the user's original compatible-endpoint request. There is no provider catalog, saved connection list, per-agent provider selection, account login, or failover path.

Store metadata in SQLite and the key in SecureStore. A running interaction snapshots the configuration revision and model. Connection edits wait until active setup/practice interactions and generation requests have ended or been explicitly cancelled; retries never silently send an existing conversation to a changed destination.

Use a manually entered model ID. Model discovery and provider-specific extensions are deferred. A user-triggered synthetic connection test can consume quota; it must use no personal content. Test streaming and structured-output behavior. When schema mode is unavailable, use JSON prompting with local validation and one bounded repair attempt. Invalid output cannot activate an agent.

Show the destination before the first request. Bind the key to its configured origin and clear it when that origin changes. Reject URL credentials, secret query parameters, insecure remote HTTP, and cross-origin redirects. Custom gateway headers, LAN HTTP exceptions, and a shared bundled key are outside scope.

### Earlier research, now deferred

Phase 1 investigated [ChatGPT authorization](https://developers.openai.com/siwc/token-sharing-open-source), [Anthropic API authentication](https://platform.claude.com/docs/en/manage-claude/authentication), and [Claude credential restrictions](https://code.claude.com/docs/en/legal-and-compliance). The user subsequently chose to leave these integrations out of the MVP. Their investigation, sign-in UI, token lifecycle, native adapter, and feasibility spikes are not current implementation tasks. Recheck the documentation if that scope is reopened.

## What stays on the phone

Use SQLite for durable structured content and SecureStore for small secrets. SQLite persists across app restarts; SecureStore is not a transcript database. Explicitly remove credentials on disconnect/reset rather than assuming uninstall clears iOS Keychain data. [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/), [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/).

| Data | Default lifecycle |
| --- | --- |
| Agent brief, instructions, notes, revisions | Persist locally until deleted; purge unreferenced historical revisions. |
| Structured creation draft | Save the explicitly entered opening goal, current fields, and unanswered question. Do not silently save a full setup dialogue inside provenance. Purge draft-only content after activation and expire inactive drafts after 30 days. |
| Raw creation dialogue | Memory only by default. If transcript saving was enabled for the interaction, retain while the draft is active and purge on activation/discard/expiry. |
| Practice turns | Memory only by default. With transcript saving enabled before the session, finalized text is saved locally until deleted. Partial captions remain transient. |
| Session metadata, recap, compact memory | Persist locally even when the raw transcript is not saved. These still contain personal content; explain that distinction. |
| Microphone audio | Process transiently, with no replay archive. Clean up unavoidable temporary files. |
| Endpoint API key | SecureStore; never SQLite, logs, diagnostics, or exported content. |

Transcript saving is selected before each interaction, using the setting as a default. A change in Settings applies to future interactions; deleting an existing transcript is a separate action. Never recover earlier unsaved turns by turning saving on later.

With saving off, keep finalized turns in memory only while the interaction and its immediate recap attempt run. Navigating within the foreground app can leave that work running. Allow one repair/retry while the source remains available. Clear source text on success, dismissal, timeout, or process termination. Backgrounding cancels in-flight inference; returning may offer a retry only if the process still has the source. After source loss, show that a recap cannot be regenerated. Do not put raw turns in a persistent job payload or promise background completion.

With saving on, retained turns allow an explicit recap retry after restart. Recap citations are navigable only when their source turns still exist; with saving off, validate against the in-memory turns and save a concise paraphrase without quotations or dangling transcript links. Agent memory derives from saved recaps, so continuity does not require full transcripts.

The app has no cloud recovery or cross-device sync. Phase 05 must exclude app content from automatic backup if promising device-only retention, and Phase 12 must verify that configuration. Provider processing is separate: the selected service receives necessary text context and applies its own retention/training policies. Local deletion cannot erase a request already received by that service. Do not claim zero retention for arbitrary endpoints.

## Voice and budget gates

Use Apple's speech recognition through a compatible native bridge in an Expo development build. Check on-device support for the locale and require local recognition; if unavailable, stop with a clear explanation instead of silently sending audio to a cloud recognizer. [On-device support](https://developer.apple.com/documentation/speech/sfspeechrecognizer/supportsondevicerecognition), [Requiring local recognition](https://developer.apple.com/documentation/speech/sfspeechrecognitionrequest/requiresondevicerecognition).

`expo-speech` supplies text-to-speech, not recognition. Test its playback callbacks, voice availability, audio routing, and silent-mode behavior on a physical iPhone. Begin with explicit turn controls and interruption; automatic turn detection is a measured enhancement. This changes the earlier preference for a hosted realtime voice service. [Expo Speech](https://docs.expo.dev/versions/latest/sdk/speech/).

Use mocks and synthetic fixtures during development. No numeric paid-testing allowance has been agreed; any live experiment must use an explicitly selected user-owned credential and a stated bounded request count. Do not provision paid services or infer a standing spending budget from BYOK support.

Local limits reduce accidental usage: one active interaction, 5/10/15-minute target durations, a 20-minute active cap, 30-minute lifetime, five-minute pause expiry, request deadlines, bounded context, and one repair attempt for structured output. They cannot enforce a provider billing ceiling or account-wide usage across apps. Report usage when supplied; show unknown cost when prices/usage are unavailable. Never label an estimate as a guaranteed spending cap. Exact reference models, prices, per-request limits, and measured latency belong in Phase 04 results.

## Work that remains

| Gate | Evidence required | Owner phase |
| --- | --- | --- |
| Creation specification | Authored cases, schemas, and layouts are documented in [creation examples](creation-examples.md); actual model/user validation remains pending. | 02 documented; 06–07, 13–14 validation |
| Open-source release setup | License, contribution/security guidance, secret-free fixtures, local build instructions. | 03, before publication |
| Voice baseline | Physical-device local recognition, TTS, interruption, lifecycle handling, and acceptable response latency; select supported OS/device range. | 04, required |
| OpenAI endpoint | Streaming, errors, JSON validation, cancellation, and secure requests through the single configured text adapter. | 04, required |
| Retention | No raw transcript written with saving off; recovery, deletion, credential removal, and backup exclusions match copy. | 05, 09, 12 |
| Pilot | Measured user-side usage, supported endpoint caveats, provider disclosures, signing/distribution costs, and actual device acceptance. | 13–14 |

The revised checklist in [MVP implementation plan](mvp-plan.md) tracks this work. Phase 1 completion means these boundaries and validation gates are written down, not that the integrations have been proven.
