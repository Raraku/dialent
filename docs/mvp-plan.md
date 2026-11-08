# MVP implementation plan

Status: Phases 01–02 are specified. Phase 03 is complete: the Expo development build opens the Agents preview on the iPhone 17 Pro simulator (iOS 26.4). Phase 04 starts with a native voice experiment and mocked replies. Physical iPhone audio tests and direct endpoint tests remain pending; 04.07 is deferred. Evidence: [development and verification](development.md).

## Scope and working rules

The MVP lets a user describe a goal, refine a persistent agent around one knowledge area and objective, and return for multiple guided voice conversations. It supports Build, Refresh, and Prepare, optional pasted notes, local session history, optional saved transcripts, recaps, and bounded agent memory. User scoring is excluded.

The Phase 01 baseline is open source, iOS first, English, no Repartee account/backend, on-device SQLite, one user-configured OpenAI endpoint, and native speech. Full transcript saving and local reminders default off. Typed setup remains available; practice is spoken. Other integrations, account sign-in, model discovery, and multiple saved connections are deferred by the user. See [decisions](decisions.md).

Use stable task IDs when tracking work. Mark a decision/research item complete when its documented outcome and evidence exist; mark implementation items complete only when their behavior and relevant verification pass. Record the change reference and evidence beside completed items. If a decision changes scope, update the relevant specification and this checklist together; mark intentionally omitted items as deferred with a reason, rather than completed.

Scope revisions retain task IDs while replacing hosted-service tasks with local-storage/provider work. Checked Phase 01/02 items are specification evidence, not proof of device feasibility, live-model behavior, or user acceptance. No source publication, paid infrastructure, or standing inference budget is implied.

Work through phases in dependency order. Each phase identifies its prerequisites and a completion gate. The first complete product path is:

**Describe goal → refine brief → create agent → have a conversation → read a recap → return to the same agent.**

## 01. Settle MVP scope and implementation decisions

Prerequisites: current product documentation.

- [x] **01.01** Preserve the confirmed goals, persistent agents, goal discovery, optional notes, guided explanations, and no scoring. Evidence: [Phase 1 product decisions](phase-1-decisions.md).
- [x] **01.02** Record iOS first, English, local development builds then a private pilot as working delivery defaults; assign the exact supported device/OS range to the Phase 04 evidence gate. Evidence: [delivery decision](phase-1-decisions.md).
- [x] **01.03** Set local saved agents/notes/recaps/memory, transcript saving off by default, resumable structured drafts, optional local reminders, and bounded sessions. Evidence: [retention and limits](phase-1-decisions.md).
- [x] **01.04** Remove Repartee accounts/sign-in; define provider connect/disconnect separately, with one OpenAI-style API-key connection; other integrations are deferred by the latest user direction. Evidence: [provider connections](phase-1-decisions.md).
- [x] **01.05** Set a $0 recurring operator-infrastructure target and no app-funded inference; use mocks until a bounded user-funded live test is selected. Do not invent a paid-test allowance or promise a monetary cap. Evidence: [budget boundary](phase-1-decisions.md).
- [x] **01.06** Select local recognition → text inference → native TTS as the first voice candidate; require explicit interruption, honest delivery tracking, and no silent cloud transcription fallback. Evidence: [voice gate](phase-1-decisions.md).
- [x] **01.07** Record research and select the OpenAI-compatible text endpoint for this MVP; retain other connection research as deferred and separate provider retention from local storage. Actual model prices and device results remain Phase 04 work. Evidence: [linked primary sources](phase-1-decisions.md).
- [x] **01.08** Choose a client-only architecture using SQLite and SecureStore; remove hosted API/auth/database/workers/relay requirements. Evidence: [technical architecture](technical.md).
- [x] **01.09** Define provisional response, interruption, recap, duration, concurrency, and context targets; require measured reference conditions rather than arbitrary endpoint guarantees. Evidence: [limits and measurements](technical.md).
- [x] **01.10** Record open-source intent, local-storage confirmation, selected defaults, superseded proposals, and remaining phase-owned gates in [decisions](decisions.md).

Completion gate met for planning: scope, cost ownership, local retention, connection options, and later validation gates are recorded. Physical-device support and live endpoint behavior/prices/limits remain unproven. Other integrations are outside the MVP.

## 02. Specify and validate the creation experience

Prerequisites: Phase 01.

- [x] **02.01** Prepare clear, vague, broad, unrelated, refresh, debate, notes, and recovery cases. Evidence: [C01–C12](creation-examples.md).
- [x] **02.02** Specify each example dialogue, proposed brief/origins, and first/returning behavior. Evidence: [worked cases and accepted-brief JSON](creation-examples.md).
- [x] **02.03** Define AgentBriefV1 with required/optional fields, bounds, scenario, approach, and first-conversation proposal. Evidence: [accepted brief schema](creation-contract.md).
- [x] **02.04** Define DraftGenerationV1 with candidate fields, provenance, unresolved items, goal choices, and at most one next question. Evidence: [draft response contract](creation-contract.md).
- [x] **02.05** Define app-owned review/activation rules, suggested-objective acceptance, and limits of schema validation. Evidence: [asking versus reviewing](creation-contract.md).
- [x] **02.06** Specify mobile layouts for goal entry, connection, clarification, evolving draft, review, correction, draft resume, and activation success/failure. Evidence: [screens A–G](design.md).
- [x] **02.07** Desk-walk the authored cases through the layouts and record design corrections; no empirical user/model validation claimed. Evidence: [route walkthrough and findings](creation-examples.md).
- [x] **02.08** Distinguish today-only steering, explicit future memory preferences, reviewed brief edits, and new-agent/repurpose choices. Evidence: [change-scope rules](creation-contract.md) and [C12](creation-examples.md).
- [x] **02.09** Specify typography, spacing, palette, accessible component states, and audio controls; calculate text contrast while leaving device checks pending. Evidence: [visual foundations](design.md).
- [x] **02.10** Reconcile the working creation specification and examples across the docs, retaining understandable purpose/approach copy. Evidence: [agent creation](agent-creation.md) and [decision register](decisions.md).

Specification gate met: authored cases trace a goal through clarification/review to a relevant first and returning conversation. Real user usefulness and model fidelity remain validation work in Phases 06–07 and 13–14.

## 03. Establish the development foundation

Prerequisites: Phases 01–02. Keep speech and the single endpoint transport separate from domain logic until Phase 04 validates them.

- [x] **03.01** Use one TypeScript client, npm/exact dependency pins and lockfile, domain/adapter boundaries, and MIT licensing. Add contribution/security guidance. Evidence: [root README](../README.md), [package](../package.json), [contribution guide](../CONTRIBUTING.md), and [license](../LICENSE).
- [x] **03.02** Scaffold Expo SDK 58 / React Native with Router and expo-dev-client; pin the compatible versions. Evidence: [package](../package.json), lockfile, app config, and passing iOS/web JS exports.
- [x] **03.03** Generate the iOS development client, install CocoaPods dependencies, and build, install, and open on the selected iPhone simulator. Verified the Agents screen on iPhone 17 Pro with iOS 26.4. Evidence: [simulator verification](development.md#verification-evidence). Physical audio validation remains in Phase 04.
- [x] **03.04** Implement Agents/History/Settings tabs and native stack routes for goal entry, example review, agent detail, setup, conversation preview, and recap. Evidence: [routes](../src/app/_layout.tsx) and seven browser interaction flows.
- [x] **03.05** Implement shared light/dark primitives, labeled inputs, semantic headings, buttons/cards/notices, and reusable empty/loading/error states. Evidence: [UI primitives](../src/ui/primitives.tsx), theme tokens, and mobile-width light/dark visual review. Follow-up [component work](components.md) adds controlled selectors/switches, editor sheets, agent/recap cards, and conversation controls.
- [x] **03.06** Add secret-free configuration and authored fixtures; accept no API keys in this preview and keep real credentials out of build values. Evidence: [.env example](../.env.example), app config, [fixtures](../src/fixtures/data.ts), and Settings.
- [x] **03.07** Define runtime brief/core record schemas, branded IDs, revision/operation tokens, stable errors, event envelopes, and repository/secret/speech/text ports. Evidence: [contracts](../src/domain/contracts.ts) and [service interfaces](../src/services/ports.ts). Full drafting/lifecycle implementations remain later phases.
- [x] **03.08** Configure TypeScript, ESLint, Prettier, Vitest, and Playwright. Verify 25 domain/fixture/preview checks and seven browser flows using synthetic data. Evidence: [tests](../tests/e2e/foundation.spec.ts) and [verification record](development.md).
- [x] **03.09** Add CI source/domain/bundle/browser checks using fixtures and no signing or inference secrets. Evidence: [workflow](../.github/workflows/checks.yml); equivalent local commands pass, remote CI execution has not been observed.
- [x] **03.10** Document client builds, native prerequisites, fixture resets, generated native files, and source/service boundaries. SQLite migration/reset commands belong to Phase 05 when the database exists. Evidence: [README](../README.md) and [development guide](development.md).

Completion gate met: the fixture client builds and opens in the iPhone simulator. Navigation, source/domain/browser checks, and JS bundles work without hosted services. [Component evidence](components.md) records which interactions run on fixtures; physical audio, inference, and persistence remain later gates.

## 04. Prove native speech and direct inference on an iPhone

Prerequisites: Phases 01 and 03. Start with synthetic content and mocks. No numeric paid-test allowance has been agreed; bound and explicitly select any user-funded live experiment before running it.

First verify that the simulator can play and interrupt a canned reply in an isolated development screen. Then add microphone permission and local recognition checks, and verify the full spoken turn on a physical iPhone. Use mocked replies until the native path works.

- [ ] **04.01** Build the native recognition/TTS experiment in a development client with mocked text inference and the proposed speech adapter; enforce local-only recognition.
- [ ] **04.02** Verify microphone/speech permissions, locale/assets, on-device availability, capture, playback, echo behavior, and cleanup on a physical iPhone.
- [ ] **04.03** Test direct mobile text requests through the single OpenAI-compatible text adapter: streaming, nonstreaming fallback, schema validation, key errors, and a manually entered model ID.
- [ ] **04.04** Test explicit interruption: stop playback, abort generation, clear queued speech, and exclude/mark unheard output in subsequent context.
- [ ] **04.05** Evaluate automatic turn detection and speaking interruption; keep explicit turn controls as the baseline and record measured limitations.
- [ ] **04.06** Verify final recognized/generated text, stable turn IDs/order, partial captions, delivery progress, late events, and transcript-off behavior.
- [ ] **04.07** **Deferred — removed from MVP:** ChatGPT authorization and its mobile spike, per the user's scope reduction on 8 November 2026. This task does not gate later phases.
- [ ] **04.08** Test speaker and supported wired/Bluetooth routes, disconnection, calls, silent mode, screen locking, backgrounding, and process termination.
- [ ] **04.09** Test network loss, timeout, expired/removed keys, rate limits, and quota exhaustion; measure stable/poor-network latency and verify no audio buffering for later upload.
- [ ] **04.10** Run creation and 5/10/15-minute samples with synthetic content under an explicitly bounded live-test request allowance; record usage/price assumptions, recognition quality, latency, and context limits.
- [ ] **04.11** Select the native speech implementation, supported iPhone/OS range, reference endpoint/model, adapter contracts, request/context/output limits, and achievable performance targets. Resolve any failure of the required local-speech path before proceeding.
- [ ] **04.12** Remove/isolate experimental code and keep other integration work out of the production path. Keep one supported speech stack and record the tested endpoint capabilities in the docs.

Completion gate: native speech plus direct BYOK works on a documented iPhone/OS range with reliable interruption, source handling, and acceptable measured latency/usage. Any required voice shortfall is resolved before full integration.

## 05. Implement local storage and the AI connection

Prerequisites: Phases 01, 03, and 04.

- [ ] **05.01** Set up isolated local development/test/pilot database configurations and migrations; no API, auth service, hosted database, or server queue.
- [ ] **05.02** Implement connection metadata and SecureStore credentials, replacement, expiry errors, explicit disconnect, and orphaned-key cleanup without Repartee sign-in.
- [ ] **05.03** Implement HTTPS endpoint validation, origin-bound credentials, redirect restrictions, manual model IDs, and a synthetic connection test with a quota-use notice.
- [ ] **05.04** Create SQLite tables/constraints for AppSettings, EndpointConfig, drafts, agents, brief/notes revisions, sessions, optional turns, recaps, memory, and reminders.
- [ ] **05.05** Add minimal local operation receipts, generations, work metadata, usage records, and deletion markers; never persist raw retry payloads when saving is off.
- [ ] **05.06** Implement revision checks, transactions, pagination, input limits, stable errors, and agent-scoped repository queries.
- [ ] **05.07** Implement the foreground generation coordinator with bounded retries, source-revision checks, and cancellation for deletion/superseded work; persist work metadata only when sources are durable.
- [ ] **05.08** Implement one local setup/practice interaction coordinator and typed provider/speech events; ignore stale generations and serialize queued recap/memory work with interactive inference while foregrounded.
- [ ] **05.09** Add local duration/request/context limits, reported-usage accounting, and explicit unknown-cost handling; never imply provider-wide budget enforcement.
- [ ] **05.10** Add bounded content-free local diagnostics; no hosted analytics or default content upload.
- [ ] **05.11** Implement transcript retention checks, backup exclusions/device data protection, deletion invalidation, and restart-safe full-reset markers before feature persistence grows.
- [ ] **05.12** Verify migrations, rollback, duplicate operations, missing secure entries, full/locked/unavailable local storage, stale events, and no raw persisted text with saving off.

Completion gate: local records, credentials, events, and foreground generation honor retention, origin, revision, and deletion boundaries. Recovery is limited to durable sources.

## 06. Implement goal discovery and prompt generation

Prerequisites: Phases 02 and 05.

- [ ] **06.01** Implement local draft create/list/read services and the collecting/reviewable/compiling/activated/discarded/expired lifecycle.
- [ ] **06.02** Merge finalized spoken and typed setup into one revisioned stream; persist only the structured draft and permitted raw dialogue.
- [ ] **06.03** Write the setup-guide instructions to extract the goal, ask one material question at a time, preserve user constraints, and avoid invented personal details.
- [ ] **06.04** Integrate structured draft generation and validate its schema, provenance, required fields, and consistency with the request; reject invalid outputs and use bounded retries.
- [ ] **06.05** Support manual field edits and transcript corrections; prevent stale generation results from overwriting them.
- [ ] **06.06** Implement the prompt compiler from accepted brief fields and application-owned templates; keep notes and memory in separate reference context.
- [ ] **06.07** Encode the shared behavior: explanations when needed, return to conversation, relevant follow-ups, uncertainty, and no scoring or readiness judgments.
- [ ] **06.08** Store immutable accepted brief/configuration revisions, exact compiled agent instructions, template/renderer/model metadata, compact provenance, and hashes; never retain a full setup dialogue as provenance.
- [ ] **06.09** Implement activation against the exact reviewed draft revision, atomically publishing the agent, initial notes, and configuration with one idempotent result.
- [ ] **06.10** Close setup capture and drain final messages before review; reject late draft changes once compilation starts, and preserve the draft after failures.
- [ ] **06.11** Implement structured-draft resume/discard/expiry; explain that exact unsaved dialogue cannot be restored. Purge saved setup transcripts on activation and retain only compact provenance/content-free receipts.
- [ ] **06.12** Verify the example goal set, unrelated goals, missing objectives, corrected speech, malicious notes, stale revisions, duplicate activation, and drafting/provider failures.

Completion gate: a rough goal produces a faithful, reviewable brief and one persistent agent with traceable instructions. No model response can activate or silently redefine the agent.

## 07. Build agent creation and the first-use experience

Prerequisites: Phases 02, 04, and 06.

- [ ] **07.01** Implement account-free onboarding and provider setup when inference is first needed; let users enter/save their initial goal before connecting, and explain local data and provider processing.
- [ ] **07.02** Build the goal-entry screen with speaking, typed setup, optional notes, and permission-denied fallback.
- [ ] **07.03** Connect creation to local speech and the selected text adapter, with visible microphone state, explicit turn/interrupt controls, pause, and explicit resume.
- [ ] **07.04** Render follow-up questions and an evolving brief from finalized messages; clearly distinguish suggestions from user-stated information.
- [ ] **07.05** Implement transcript correction, direct field editing, and conversational refinement while preserving confirmed edits. Preview brief editing/review/cancel components exist; durable drafting, protected provenance, and AI refinement remain pending. See [components](components.md).
- [ ] **07.06** Build review with purpose, area, approach, scope, scenario, and proposed opening; offer Create agent, Refine, and Save draft.
- [ ] **07.07** Handle lost connection, missing credentials, capability/generation failure, revision conflict, duplicate submission, cancellation, and structured-draft resumption.
- [ ] **07.08** Build the Agents list with names/objectives, unfinished drafts, and empty-state example goals that enter the normal creation flow.
- [ ] **07.09** Build basic agent detail with the accepted brief/notes and Start first conversation; creation must not start recording automatically.
- [ ] **07.10** Verify a clear goal, a vague goal, and a corrected spoken goal all reach the expected saved agent on-device, including leaving and reopening setup.

Completion gate: a user can create a useful agent through the intended goal-first experience, with a working typed setup fallback and recoverable drafts.

## 08. Implement practice conversations

Prerequisites: Phases 04, 05, and 07.

- [ ] **08.01** Build conversation setup from the agent's suggested intention/focus and target duration; reuse saved Prepare context and ask only for missing scenario details.
- [ ] **08.02** Create sessions from an accepted active agent revision; reject stale revisions, archived/deleted agents, unusable connections, and competing local interactions.
- [ ] **08.03** Compose runtime context from application rules, the accepted agent configuration, today's brief, notes, compatible memory when available, and current exchanges.
- [ ] **08.04** Implement persistent session metadata separately from transient listening/responding/speaking/muted states, optional text persistence, and recap availability.
- [ ] **08.05** Integrate native recognition/TTS with direct text inference; resolve the selected user credential securely and stop local capture/playback immediately on cancellation.
- [ ] **08.06** Implement Build, Refresh, and Prepare behavior, including explanations during rehearsal and a return to the scenario afterward.
- [ ] **08.07** Build the conversation screen with focus, intention, timer, audio state, live partial/final text, and a visible transcript-saving choice established before start. Controlled approach/length/retention and conversation UI now exist in the preview; actual timing/speech/events remain pending.
- [ ] **08.08** Implement mute, pause/resume, explicit interruption, and end, including provider cancellation and unheard-output handling.
- [ ] **08.09** Implement foreground/background, lock-screen, call, route-change, and app-termination behavior; returning to the foreground must not resume capture.
- [ ] **08.10** Implement target wrap-up, local active/lifetime caps, paused expiry, request deadlines, and startup reconciliation of abandoned sessions.
- [ ] **08.11** Implement explicit reconnection with a new generation and available context; reject stale events and avoid automatic replay or provider switching.
- [ ] **08.12** Expose partial/unsaved speech and finish as interrupted when recovery is impossible; after process death, preserve metadata and only opted-in saved turns.
- [ ] **08.13** Verify each intention with the same saved agent and confirm session steering leaves the lasting objective/configuration unchanged.

Completion gate: a created agent can conduct and safely end a useful spoken conversation in all three intentions on a real device.

## 09. Generate recaps, expose history, and honor optional transcripts

Prerequisites: Phase 08 and the foreground generation coordinator from Phase 05.

- [ ] **09.01** Persist session metadata in both modes and finalized turns only when transcript saving was enabled; test that raw text never enters files/state/diagnostics/work payloads with saving off.
- [ ] **09.02** Handle duplicate/out-of-order events, bounded final-event draining, source revision watermarks, and delivery/coverage before recap generation.
- [ ] **09.03** Separate session completion from pending/ready/failed_retryable/unavailable_source_lost/not_applicable recap states as defined in [data model](data-model.md).
- [ ] **09.04** Generate structured recaps in the foreground from available finalized/delivered turns: subjects, takeaways, revisit questions, next conversation, optional expression suggestion, and coverage.
- [ ] **09.05** Validate attribution/evidence against available source; retain turn links only for saved transcripts, and save paraphrases without exact quotations when the source is ephemeral. Reject scoring and invented achievements.
- [ ] **09.06** Implement bounded repair/retry while source exists; allow explicit retry after restart only for retained sources, and show unavailable source clearly otherwise.
- [ ] **09.07** Build recap UI that can be left while the app stays foregrounded; explain background cancellation/source expiry and offer transcript navigation only when turns exist.
- [ ] **09.08** Build paginated History and per-agent session lists with intention filters, duration, date, and completed/interrupted status.
- [ ] **09.09** Keep setup dialogue out of practice history and display historical purpose when a session used an older agent revision.
- [ ] **09.10** Demonstrate creation → conversation → saved recap → restart → second session with transcripts off, plus opt-in transcript retrieval and source-loss recovery cases.

Completion gate: the complete loop works with durable agents/recaps and optional transcripts; source loss and failed generation are represented honestly without hidden transcript storage.

## 10. Add bounded memory and agent evolution

Prerequisites: Phase 09.

- [ ] **10.01** Define compact memory with concepts, unresolved questions, explicit preferences, source session/recap versions, compatible brief revision, and memory epoch.
- [ ] **10.02** Generate/update memory only from eligible retained recaps, preserving partial coverage and excluding deleted or pre-reset sessions.
- [ ] **10.03** Inject relevant bounded memory into new conversations, with a fallback to brief/notes when memory is absent, stale, or rebuilding.
- [ ] **10.04** Build memory inspection/reset, invalidate old-epoch work, and end active interactions that still use reset material.
- [ ] **10.05** Build Edit agent through conversational or direct brief edits, using a new draft based on the current accepted revision. Preview direct edits, change review, new-agent/repurpose choices, and immutable sample-brief references exist; durable edit drafts/publication remain pending.
- [ ] **10.06** Show the proposed brief changes and memory consequence; publish a new immutable revision only after explicit application and after an active conversation ends.
- [ ] **10.07** Implement new-agent versus repurpose choices for material area/objective changes; repurposing starts a new memory boundary while preserving visible history.
- [ ] **10.08** Implement notes revisions, archive/restore, and agent list filtering; restored agents do not silently re-enable reminders.
- [ ] **10.09** Keep practice, recap, and memory generation unable to publish brief changes; session-only preferences must stay scoped to that session.
- [ ] **10.10** Verify two agents with the same knowledge area remain isolated, repeat conversations use relevant memory, and resets/repurposing prevent old context from returning.

Completion gate: returning conversations have useful continuity, and the user controls lasting changes without hidden objective drift.

## 11. Implement the revisit and reminder loop

Prerequisites: Phases 09–10 and reminder scope resolved in 01.03.

- [ ] **11.01** Implement per-agent cadence, chosen local time/time zone, anchor date, next due date, enabled state, snooze, and revision.
- [ ] **11.02** Advance the anchor only after a completed practice session with finalized user speech; setup, empty attempts, and interruptions do not reset it.
- [ ] **11.03** Show agents due for a revisit and a relevant next-conversation suggestion regardless of notification permission.
- [ ] **11.04** Build opt-in reminder settings and request notification permission only when the user enables them.
- [ ] **11.05** Schedule one local notification for the next due date using generic text and a stored occurrence key; an ignored reminder stays due without repeated notifications.
- [ ] **11.06** Implement snooze, cadence/time-zone edits, foreground reconciliation, cancellation, and prevention of duplicate or immediate catch-up notifications.
- [ ] **11.07** Route notification taps to existing agent detail without starting audio; handle deleted/archived agents and reset local data.
- [ ] **11.08** Verify denied permission, zones/daylight-saving boundaries, restart, archive/restore, deletion/reset, and repeated scheduling.

Completion gate: users can return on their own or through an optional reliable reminder without notifications exposing their goals or starting capture.

## 12. Complete data controls and retention

Prerequisites: Phases 05–11. Retention and stale-result/deletion checks must already protect earlier work.

- [ ] **12.01** Build Settings with the single AI connection, permission status, transcript-saving default, local/provider retention explanations, and data controls.
- [ ] **12.02** Implement deletion for drafts, transcripts alone, sessions, agents, and all local data; show affected data, errors, and retry.
- [ ] **12.03** Stop affected audio/requests, exclude pending-deletion content from reads/context, invalidate pending results, and apply local deletion generations.
- [ ] **12.04** Purge dependent content and notifications; when deleting a transcript alone, remove transcript links/quoted evidence while keeping the clearly labeled saved recap.
- [ ] **12.05** Invalidate/rebuild memory and revisit dates from remaining eligible recaps after session deletion; reject late events/results that would restore deleted content.
- [ ] **12.06** Finish draft expiry, setup-turn cleanup, unreferenced revisions, transient recap-source expiry, temporary audio cleanup, and startup crash reconciliation.
- [ ] **12.07** Implement restart-safe full local reset, including SQLite content, orphaned secure entries, endpoint configuration, pending work, and device notifications.
- [ ] **12.08** Implement provider disconnect separately from data deletion: remove credentials and cancel requests while preserving agents; label local removal versus provider-side revocation accurately.
- [ ] **12.09** Verify backup exclusions and storage disclosure; document configured-endpoint processing and uncertainty without promising provider-side erasure from local deletion.
- [ ] **12.10** Test deletion/reset during drafting, activation, speech, recap/memory generation, app backgrounding, and process restart, including stale results and failed key removal.

Completion gate: retained data and derived context can be removed predictably, and completed deletion cannot be undone by asynchronous work.

## 13. Verify the complete MVP and harden failure paths

Prerequisites: Phases 07–12. Tests for critical behavior should have been added alongside their implementation; this phase integrates them.

- [ ] **13.01** Map every acceptance criterion in [features](features.md) and [agent creation](agent-creation.md) to an implemented path and verification evidence.
- [ ] **13.02** Run end-to-end flows for spoken creation, typed setup fallback, refinement, activation, all three session intentions, recaps, restart, and repeat conversations.
- [ ] **13.03** Review creation and conversation outputs using the agreed example set: fidelity to goals, limited questioning, explanations, relevant follow-ups, and honest uncertainty.
- [ ] **13.04** Test user-supplied notes and model output that attempt to override instructions, fabricate sources, access another agent, alter objectives, or introduce scores.
- [ ] **13.05** Run integration checks for cross-agent context isolation, duplicate activation, stale revisions/generations, provider changes, secret origin binding, and transcript-off non-persistence.
- [ ] **13.06** Exercise provider timeouts, unsupported parameters, rate/quota limits, malformed streams/JSON, unavailable local storage/secure storage, source loss, and context overflow.
- [ ] **13.07** Repeat physical-device audio tests on the supported device/OS matrix, including routes, calls, backgrounding, locks, forced termination, and poor networks.
- [ ] **13.08** Audit accessibility: text scaling, VoiceOver labels/focus, touch targets, contrast, reduced motion, captions, keyboard handling, and explicit audio states.
- [ ] **13.09** Verify reminders and data/credential controls end to end, including provider disconnect, full reset, and stale taps for missing agents.
- [ ] **13.10** Check local diagnostics, runtime state persistence, build artifacts, and crash output for exposed keys, turns, notes, goals, prompts, or recaps.
- [ ] **13.11** Measure latency, interruption, recap availability, cleanup, and user-side usage against Phase 01/04 targets; record device/model/network conditions and unknown-cost limitations.
- [ ] **13.12** Fix release-blocking defects, rerun affected checks, and document remaining limitations rather than silently relaxing requirements.

Completion gate: the supported product paths and material failure cases pass, with evidence for privacy, reliability, accessibility, and conversation quality.

## 14. Prepare distribution and deliver a pilot

Prerequisites: Phase 13 and the selected release path from Phase 01.

- [ ] **14.01** Finalize app identity, icon, splash assets, bundle identifiers, signing, version/build numbers, permission text, and required release configuration.
- [ ] **14.02** Configure reproducible local/release builds, versioned SQLite migrations, and compatibility checks for installed local data; no backend deployment.
- [ ] **14.03** Install the release candidate on isolated pilot test devices/data and verify the production configuration has no test credentials or shared inference keys.
- [ ] **14.04** Exercise migration failure recovery and app upgrades without losing accepted configurations/history; verify the documented limitations of device-only data and no cloud restore.
- [ ] **14.05** Prepare accurate local/provider privacy and retention copy, support contact, deletion/reset instructions, and distribution metadata; verify current platform requirements and signing/distribution expenses before release.
- [ ] **14.06** Write support guidance for provider outage/quota/auth errors, local generation failure, reset failure, key rotation, source loss, and speech-device incompatibility.
- [ ] **14.07** Provide local health/error diagnostics and user-visible usage information without requiring hosted monitoring, analytics, or secret/content uploads.
- [ ] **14.08** Create and distribute the pilot build through the selected private iOS channel; verify the intended open-source license and repository material before any publication.
- [ ] **14.09** Smoke-test clean install: connect a provider, create an agent, converse with transcripts off, revisit, opt into a reminder/transcript, disconnect, and delete all test data.
- [ ] **14.10** Collect pilot feedback on discovery, brief accuracy, conversation usefulness, native speech, BYOK setup, and retention expectations; review voluntarily supplied content-free reliability/usage evidence.
- [ ] **14.11** Fix pilot blockers and update documentation with the actual providers, versions, limits, retention behavior, and known limitations.
- [ ] **14.12** Record the MVP acceptance decision and remaining backlog. If public release is part of the agreed scope, complete submission/review and release the validated build; otherwise record public launch as a separate follow-up.

Completion gate: the selected audience can install/use the MVP with their own inference connection, local data behavior is verified, and the release decision is backed by pilot evidence.

## Milestones and requirement coverage

| Milestone | Completed phases | Demonstration |
| --- | --- | --- |
| Definition ready | 01–02 | A user's goal maps to a reviewable agent brief and expected behavior. |
| Technical feasibility established | 03–04 | Native speech and the single OpenAI-compatible adapter work on-device. |
| Agent creation works | 05–07 | Spoken or typed setup creates one private, versioned agent. |
| First complete conversation loop | 08–09 | The saved agent supports practice, durable history, a recap, and another session. |
| Continuing use works | 10–12 | Memory, revisions, reminders, and data controls behave consistently. |
| Pilot ready and delivered | 13–14 | Accepted behavior, device reliability, operational controls, and distribution are verified. |

| Requirement | Main implementation phases |
| --- | --- |
| Goal-first agent creation and generated prompts | 02, 06, 07 |
| One persistent agent with multiple conversations | 05, 07, 08, 09, 10 |
| Build, Refresh, Prepare, and guidance when unfamiliar | 06, 08, 13 |
| Optional pasted notes with explicit context boundaries | 06, 07, 08, 10 |
| Local history, optional transcripts, faithful recaps, and bounded memory | 05, 09, 10 |
| Optional revisit reminders | 11 |
| One OpenAI endpoint and credential controls | 04, 05, 07, 12 |
| Local data, deletion, retention, and usage bounds | 05, 09, 12, 13, 14 |
| No scoring or inferred readiness | 01, 02, 06, 09, 10, 13 |
| Real-device voice reliability and accessibility | 04, 07, 08, 13 |

## MVP completion criteria

- [ ] A user can describe a goal and create a fitting agent without writing a prompt.
- [ ] The accepted area, objective, and approach visibly shape the first and subsequent conversations.
- [ ] One agent supports multiple sessions across Build, Refresh, and Prepare with guided explanations.
- [ ] Saved agents, notes, recaps, memory, and revisions remain on-device; transcript saving defaults off and honors the selected retention mode.
- [ ] Audio controls, interruptions, reconnection, and session limits work on supported physical devices.
- [ ] The revisit loop works with notifications disabled as well as enabled.
- [ ] Model outputs and product screens contain no user grades, hidden mastery scores, or readiness judgments.
- [ ] The user-configured OpenAI endpoint, credential removal, local diagnostics/reset, usage bounds, and distribution work without a Repartee backend.
- [ ] Accepted tests and pilot checks pass; remaining limitations and any explicitly deferred items are documented.

## Outside this implementation plan

Android release; multilingual support; fully typed practice; Repartee accounts or hosted storage/sync/recovery; hosted inference/speech credits; cloud transcription fallback; realtime speech-to-speech; ChatGPT/Claude account login; Anthropic or other provider adapters; model discovery and multiple saved connections; raw prompt editing; agent sharing/marketplaces; autonomous tasks; file/URL ingestion; web research; audio replay; background voice; bundled offline inference; scoring; curricula/flashcards; code execution; multiplayer; billing; and full debate/presentation simulation.

These require separate scope decisions. They must not enter the MVP implicitly while implementing an adjacent feature.
