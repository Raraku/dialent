# MVP implementation plan

Status: Phases 01–03 are complete. Phases 05–12 are implemented and verified with local fixtures. The simulator checks in Phases 04 and 13–14 cover native app behavior, Release builds, and failure paths. Physical audio, live inference, supported-device sign-off, distribution, and pilot gates remain open. Task 04.07 is deferred. See [development and verification](development.md).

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

The isolated [Voice Lab](voice-lab.md) is installed in the physical iPhone development build. The user confirmed the native playback, interruption, and spoken-turn checks on the phone. The lab now includes an optional single-endpoint test, verified against mock responses. Live endpoint compatibility and the remaining physical audio checks are still open.

- [x] **04.01** Build the native recognition/TTS experiment in a development client with mocked text inference and enforce local-only recognition. Evidence: [Voice Lab](voice-lab.md), successful signed Debug build and installation, and an iOS bundle served to the iPhone 18 Pro (iOS 27.2). Physical audio checks remain in 04.02.
- [ ] **04.02** Verify microphone/speech permissions, locale/assets, on-device availability, capture, playback, echo behavior, and cleanup on a physical iPhone. User reported the lab worked on iPhone 18 Pro (iOS 27.2); detailed route and cleanup checks are still pending.
- [ ] **04.03** Test direct mobile text requests through the single OpenAI-compatible text adapter. The user reported HTTP 200 and an out-of-sequence choice. The simulator verified nonzero choices, early and provider-specific finish markers, separate streaming usage frames, and the distinction between a reachable endpoint and readable assistant text. A normal streamed reply passed. Live practice requests with the reference model remain open. [Connection test details](voice-lab.md#optional-endpoint-test)
- [x] **04.04** Verify explicit interruption stops playback and generation. The simulator handed interrupted playback to a new capture, sent only the delivered assistant prefix in later context, and closed a cancelled stream before recap generation. [Simulator evidence](development.md#verification-evidence)
- [ ] **04.05** Evaluate automatic turn detection and speaking interruption. Conversations now use a local 1.5-second silence window with **Send now** available; deterministic detector and turn-lifecycle checks cover silence, continuation, and cancellation. Measure real microphone, noise, and Bluetooth behavior on the physical phone. Earlier simulator recognition failed during silence trials. [Speech behavior and limits](apple-speech.md#automatic-conversation-turns), [simulator evidence](development.md#local-speech-recognition-on-the-simulator).
- [x] **04.06** Verify finalized text, stable turn order, partial captions, delivery progress, late events, and transcript-off behavior with synthetic speech and loopback inference. After simulator relaunch, SQLite retained ordered turns only for the opted-in conversation. Physical recognition accuracy remains part of **04.02**. [Simulator evidence](development.md#verification-evidence).
- [ ] **04.07** **Deferred — removed from MVP:** ChatGPT authorization and its mobile spike, per the user's scope reduction on 8 November 2026. This task does not gate later phases.
- [ ] **04.08** Test speaker and supported wired/Bluetooth routes, disconnection, calls, silent mode, screen locking, backgrounding, and process termination. The simulator exercised real backgrounding and process termination and replayed native audio interruption and route-change notifications. Physical audio and system events remain open. [Simulator evidence](development.md#verification-evidence)
- [ ] **04.09** Test network loss, timeout, expired/removed keys, rate limits, and quota exhaustion. The simulator verified a dropped reply, rejected credentials, and explicit recovery with the original model. Measure stable and poor-network latency and verify audio cleanup on the physical device. [Simulator evidence](development.md#verification-evidence)
- [ ] **04.10** Run creation and 5/10/15-minute samples with synthetic content under an explicitly bounded live-test request allowance; record usage/price assumptions, recognition quality, latency, and context limits.
- [ ] **04.11** Select the native speech implementation, supported iPhone/OS range, reference endpoint/model, adapter contracts, request/context/output limits, and achievable performance targets. The Release app launched and ran offline creation on the iOS 17.2 simulator, which reported local recognition unavailable. iOS 16.4 is the build minimum. The reference endpoint and supported physical iPhone/OS range remain open. [Release simulator evidence](development.md#release-on-ios-172)
- [x] **04.12** Isolate Voice Lab to the iOS development build and keep one speech stack. The clean Release build omitted lab controls, and the development simulator still opened the lab from Settings. [Tested endpoint capabilities](voice-lab.md#optional-endpoint-test), [verification evidence](development.md#verification-evidence).

Completion gate: native speech plus direct BYOK works on a documented iPhone/OS range with reliable interruption, source handling, and acceptable measured latency/usage. Any required voice shortfall is resolved before full integration.

## 05. Implement local storage and the AI connection

Prerequisites: Phases 01, 03, and 04.

- [x] **05.01** Set up isolated local development/test/pilot database configurations and migrations. Debug and Release use separate local files, and automated tests use temporary databases. Evidence is in the [storage implementation](../src/services/storage/device-store.native.ts) and [verification record](development.md#verification-evidence).
- [x] **05.02** Store one connection’s settings in SQLite and bind its device-only Keychain credential to the saved origin and revision. Preserve the connection on upgrade, report missing or rejected credentials, and clear orphaned credentials on a fresh install. Disconnect preserves the library. [Simulator evidence](development.md#verification-evidence)
- [x] **05.03** Implement HTTPS endpoint validation, origin-bound credentials, redirect restrictions, manual model IDs, and a synthetic connection test with a quota-use notice. Evidence is in the [connection panel](../src/features/connection/endpoint-panel.tsx) and [adapter tests](../tests/integration/openai-compatible.test.ts).
- [x] **05.04** Create SQLite tables and constraints for settings, endpoint configuration, drafts, agents, brief and notes revisions, sessions, opted-in turns, and reminders. Recaps and saved preferences live in validated session records. Memory projects those records within the agent’s current epoch. [Migrations](../src/services/storage/database.ts), [data model](data-model.md), [storage tests](../tests/integration/local-library.test.ts).
- [x] **05.05** Add minimal local operation receipts, generations, work metadata, usage records, and deletion markers. The worked-case simulator retained unique activation receipts, recap source revisions, and content-free request records. Separate reset and deletion checks cover retries and late work. [Data model](data-model.md#entities), [storage tests](../tests/integration/local-library.test.ts), [simulator evidence](development.md#verification-evidence).
- [x] **05.06** Implement revision checks, transactions, pagination, input limits, stable errors, and agent-scoped repository queries. [SQLite checks](../tests/integration/local-library.test.ts) cover stale writes, rollback, scoped history and revisions, and recovery. The simulator verified stale notes protection, notes consent, scoped pagination, and historical revision pinning across relaunch.
- [x] **05.07** Bind foreground draft and recap work to its source revision. Cancel it on deletion or supersession, including while credentials load. Draft requests send once per action. Recaps permit one repair for invalid output, then use explicit retry when the source is available. Only retained turns can support retry after restart. [Simulator evidence](development.md#verification-evidence)
- [x] **05.08** Share one foreground reservation across audio, setup guidance, practice, recaps, and connection operations. Keep the reservation until native audio stops. Typed operation events reject stale callbacks. Recap work can be retried after a conflicting operation, and memory is projected locally from retained summaries. [Simulator evidence](development.md#verification-evidence)
- [x] **05.09** Bound practice duration, turns, request time, output tokens, and context. Show reported input and output counts separately, mark missing counts, and leave cost unknown.
- [x] **05.10** Keep the latest 100 attempted AI requests in local diagnostics. Store request purpose, elapsed time, normalized status, output limit, and reported usage. [Simulator evidence](development.md#verification-evidence)
- [x] **05.11** Enforce transcript opt-in in SQLite, exclude the database directory from backup, apply iOS data protection, invalidate pending writes on deletion, and persist the local-reset marker until device cleanup succeeds. [Native storage module](../modules/repartee-storage/ios/ReparteeStorageModule.swift), [verification](development.md#verification-evidence)
- [x] **05.12** Verify migrations, rollback, duplicate operations, missing secure entries, full/locked/unavailable local storage, stale events, and no raw persisted text with saving off. [Simulator and automated evidence](development.md#verification-evidence)

Completion gate: local records, credentials, events, and foreground generation honor retention, origin, revision, and deletion boundaries. Recovery is limited to durable sources.

## 06. Implement goal discovery and prompt generation

Prerequisites: Phases 02 and 05.

- [x] **06.01** Implement local draft creation, listing, resumption, and lifecycle. Reviewability derives from the saved goal and structured brief. Compilation and activation share a transaction. Discard and expiry remove draft content. [Lifecycle](data-model.md#draft-lifecycle), [storage tests](../tests/integration/local-library.test.ts).
- [x] **06.02** Put finalized speech in the same editable goal or answer field as typed input. Save the corrected goal and structured draft, with follow-up answers kept in memory until sent.
- [x] **06.03** Write the [setup-guide instructions](../src/services/drafting/draft-guide.ts) for a coherent goal, one material follow-up, preservation of explicit edits, and user-stated evidence for personal details. Behavioral quality with live models remains part of Phase 13.
- [x] **06.04** Generate structured drafts through the [configured endpoint](../src/services/drafting/draft-guide.ts). Validate shape and source references before saving. Each tap sends at most one request. A failure retains the previous draft for a user-initiated retry. See the [tests](../tests/integration/draft-guide.test.ts) and [simulator evidence](development.md#verification-evidence).
- [x] **06.05** Let users correct recognized text and protect direct edits. Revision checks and cancellation prevent stale suggestions from overwriting a newer draft.
- [x] **06.06** Compile reviewed briefs with an application-owned template. The [compiler](../src/domain/agent-prompt.ts) receives only the accepted brief. Notes and memory are separate inputs for the runtime context in 08.03.
- [x] **06.07** Encode explanations followed by a return to conversation, relevant questions, uncertainty, and no scoring or readiness judgments in the [agent prompt](../src/domain/agent-prompt.ts).
- [x] **06.08** Store immutable accepted brief revisions with the exact compiled instructions, template and renderer versions, configured drafting model when known, compact field origins, and a SHA-256 fingerprint. Older revisions receive fingerprints of their existing prompts. Agent detail exposes the accepted revision and prompt. [Simulator evidence](development.md#verification-evidence)
- [x] **06.09** Publish the exact reviewed draft revision, initial notes, and compiled configuration in one transaction. Repeating activation of the same draft revision returns the existing agent. Evidence covers rollback in [automated SQLite tests](../tests/integration/local-library.test.ts) and duplicate publication on the [simulator](development.md#verification-evidence).
- [x] **06.10** Wait for finalized speech before review. Explicit pause discards the pending result, and late callbacks or outdated revisions cannot modify a published draft.
- [x] **06.11** Resume and discard structured drafts, expire them after 30 inactive days on launch or return to the foreground, and show how to re-enter an unsent answer. Activation removes the draft and keeps its receipt and compact provenance. Setup dialogue is transient by default.
- [x] **06.12** Verify the 12 [authored creation cases](creation-examples.md#simulator-replay) with simulator fixtures, including unrelated goals, missing objectives, corrected speech, malicious notes, stale revisions, duplicate activation, and drafting/provider failures. Live model fidelity remains in **13.03**.

Completion gate: a rough goal produces a faithful, reviewable brief and one persistent agent with traceable instructions. No model response can activate or silently redefine the agent.

## 07. Build agent creation and the first-use experience

Prerequisites: Phases 02, 04, and 06.

- [x] **07.01** Offer account-free [provider setup](../src/app/connection.tsx) from Settings and after entering a goal. The [creation screen](../src/app/create.tsx) saves the goal before opening connection setup and shows the destination and contents of the first requested model call.
- [x] **07.02** Support speaking, typed setup, and optional notes. The simulator verified that denied recognition leaves typed setup available.
- [x] **07.03** Connect the same draft flow to local recognition and the selected endpoint. Show microphone state and explicit Finish and Pause controls. Continuing after Pause takes a new Speak action.
- [x] **07.04** Render one follow-up question, goal choices, and an evolving brief from finalized typed input. Label suggestions and edits separately. The [simulator run](development.md#verification-evidence) exercised a restored follow-up and protected edit.
- [x] **07.05** Correct final speech before submission, edit structured fields, and refine through follow-up questions. The draft validator and state protect confirmed edits.
- [x] **07.06** Show purpose, area, approach, scope, preparation scenario, and the proposed opening in [review](../src/features/agents/brief-review.tsx). Offer Create agent, Refine, and Save draft. Review and activation use the same [brief resolver](../src/domain/reviewed-draft.ts).
- [x] **07.07** Handle lost connection, missing credentials, capability and generation failures, revision conflict, duplicate submission, cancellation, and structured-draft resumption. The simulator replaced only a missing key and returned to the same draft. [Simulator evidence](development.md#verification-evidence), [draft tests](../tests/integration/draft-guide.test.ts).
- [x] **07.08** Show agents, unfinished drafts, and example goals that enter the normal creation flow.
- [x] **07.09** Show accepted brief and notes on agent detail, with a separate action to start a conversation. Publication opens detail with the microphone off.
- [x] **07.10** Verified a clear typed goal offline and a vague spoken goal with a corrected follow-up on the simulator. Both resumed after relaunch and published the reviewed brief. Recognition events and endpoint replies were synthetic. [Verification evidence](development.md#verification-evidence)
- [x] **07.11** Offer creation transcript opt-in before setup. Keep submitted setup dialogue while the draft is active and purge it on activation, discard, expiry, or reset. The simulator verified migration, relaunch, and cleanup. [Retention rules](data-model.md#draft-lifecycle), [verification](development.md#verification-evidence).

Completion gate: a user can create a useful agent through the intended goal-first experience, with a working typed setup fallback and recoverable drafts.

## 08. Implement practice conversations

Prerequisites: Phases 04, 05, and 07.

- [x] **08.01** Build [conversation setup](../src/app/agents/[agentId]/setup.tsx) with suggested intention, focus, and duration. Preserve the saved Prepare scenario when the situation is unchanged. Ask for the situation when it is absent.
- [x] **08.02** Start from the current accepted agent and check connection, audio readiness, and foreground availability before creating a session. Storage tests reject stale, archived, and deleted agents and missing connections. The simulator verified that busy and backgrounded starts leave practice inactive. [Simulator evidence](development.md#verification-evidence)
- [x] **08.03** Compose runtime context from the exact accepted prompt, today’s setup, selected notes, compatible recap memory, saved preferences, and bounded delivered exchanges. [Practice context](../src/services/practice/context.ts)
- [x] **08.04** Keep listening, responding, speaking, and mute state transient. SQLite saves session metadata, recap state, and only opted-in finalized turns. Relaunch restores saved records and resolves pending recap states according to their available source. [Simulator evidence](development.md#verification-evidence)
- [x] **08.05** Integrate the [native speech bridge](../src/services/voice/native.ts) with the [practice runtime](../src/features/conversations/practice-runtime.ts) and configured text provider. Evidence includes native playback on the simulator and synthetic finalized speech through JSON and streaming. Physical capture remains a separate gate.
- [x] **08.06** Implement Build, Refresh, and Prepare request behavior, including guidance and a return to the rehearsal. Simulator fixtures verified the intention-specific context, same-agent recap continuity, and playback of the explanation and return. [Case evidence](creation-examples.md#simulator-replay).
- [x] **08.07** Show focus, intention, timer, audio state, partial/final text, and the selected transcript mode on the [practice screen](../src/features/conversations/live-practice.tsx). Establish the retention choice in setup before any turn.
- [x] **08.08** Implement mute, pause, resume, explicit interruption, and end. The [runtime tests](../tests/integration/practice.test.ts) verify cancellation, late-event rejection, and recording only the delivered portion of interrupted speech.
- [x] **08.09** Implement foreground/background, lock-screen, call, route-change, and app-termination behavior. Simulator backgrounding and termination plus injected iOS audio notifications verified cancellation, playback cleanup, and explicit resume. Physical lock, call, and accessory checks remain in **13.07**. [Verification evidence](development.md#verification-evidence)
- [x] **08.10** Implement target wrap-up, active and lifetime limits, pause expiry, request deadlines, and startup reconciliation. The accelerated simulator clock verified the 20-active-minute, 30-total-minute, and five-minute pause boundaries through the practice screen. [Simulator evidence](development.md#verification-evidence)
- [x] **08.11** Resume explicitly with the original endpoint and model and revalidate the session’s saved context. Start a new request generation on the next finalized turn. A background transition cancels a pending resume check. [Simulator evidence](development.md#verification-evidence)
- [x] **08.12** Label discarded partial speech, preserve finalized turns according to the transcript setting, and record an interruption when the user ends during failed recovery. Relaunch marks active sessions interrupted and restores only opted-in finalized turns. [Simulator evidence](development.md#verification-evidence)
- [x] **08.13** Run each intention with the same saved agent through simulator fixtures and confirm that the accepted brief stays unchanged. See [verification evidence](development.md#verification-evidence) and [SQLite tests](../tests/integration/local-library.test.ts).

Completion gate: a created agent can conduct and safely end a useful spoken conversation in all three intentions on a real device.

## 09. Generate recaps, expose history, and honor optional transcripts

Prerequisites: Phase 08 and the foreground generation coordinator from Phase 05.

- [x] **09.01** Persist session metadata in both modes and finalized user and delivered partner text only with opt-in. The [SQLite integration test](../tests/integration/local-library.test.ts) checks both modes and enforces a foreign key against transcript-off writes. The [simulator run](development.md#verification-evidence) confirms zero stored turns in both transcript-off sessions.
- [x] **09.02** Freeze the source revision and delivery coverage at session close. [Practice tests](../tests/integration/practice.test.ts) cover duplicate/late events, final recognition within the drain, and cutoff without a final event.
- [x] **09.03** Store recap state independently of session completion. [SQLite tests](../tests/integration/local-library.test.ts) verify recovery of ready, retryable, and lost-source sessions.
- [x] **09.04** Generate structured recaps in the foreground with subjects, takeaways, revisit questions, next focus, optional phrasing, and coverage. See [simulator verification](development.md#verification-evidence).
- [x] **09.05** Validate cited turns, attribution, and phrasing against the available source. Keep links only with a retained transcript and reject quoted markup and copied phrases in transcript-off summaries. [Tests](../tests/integration/recaps.test.ts) cover invalid sources, scoring fields, and example readiness claims.
- [x] **09.06** Allow one repair after an invalid structured reply. A user can retry while eligible source remains. [Simulator verification](development.md#verification-evidence) covers retained retry and lost ephemeral source after restart.
- [x] **09.07** Show recap availability, source expiry, and available transcript links in [Session recap](../src/app/sessions/[sessionId]/recap.tsx). [Foreground jobs](../src/services/recaps/jobs.ts) continue across screens and cancel when the app leaves the foreground.
- [x] **09.08** Page History and per-agent session lists through SQLite in groups of 12. The lists filter by intention and show duration, date, and completed/interrupted status. [Simulator evidence](development.md#verification-evidence)
- [x] **09.09** Keep setup dialogue out of practice history. The history card and recap show the historical purpose when a session used an older agent revision. [Simulator evidence](development.md#verification-evidence)
- [x] **09.10** Verify the native flow from creation to a saved Build recap, restart, and a Refresh conversation on the same agent with transcripts off. After another restart, verify the Refresh source-loss screen and retry a Prepare recap from its opted-in transcript. [Simulator evidence](development.md#verification-evidence)

Completion gate: the complete loop works with durable agents/recaps and optional transcripts; source loss and failed generation are represented honestly without hidden transcript storage.

## 10. Add bounded memory and agent evolution

Prerequisites: Phase 09.

- [x] **10.01** Keep bounded concepts, questions, and explicitly saved preferences. Source session IDs, recap versions, and the current memory epoch scope the projection.
- [x] **10.02** Project memory locally from eligible retained recaps. Preserve partial coverage and exclude missing sources or pre-reset sessions. [Memory projection](../src/domain/continuity.ts)
- [x] **10.03** Include bounded memory in new conversations, with a fallback to the brief and selected notes when sources are missing or stale or space is limited. [Practice context](../src/services/practice/context.ts)
- [x] **10.04** Let users inspect sources and reset memory from agent detail. Reset interrupts practice for that agent and excludes all earlier epochs, including late recaps.
- [x] **10.05** Save and resume an edit draft based on the accepted revision. Support direct field editing and an optional AI proposal from a typed change request.
- [x] **10.06** Show the memory consequence and all changed brief fields before applying. Commit only the reviewed draft revision and require the current conversation to end first.
- [x] **10.07** Default changes to area or purpose to a separate agent. Explicit repurposing starts a new memory epoch and preserves the old brief on historical sessions. [Simulator evidence](development.md#verification-evidence)
- [x] **10.08** Save notes revisions, archive and restore agents, and separate archived agents in the Agents list. Restoring leaves the revisit schedule off.
- [x] **10.09** Keep publication separate from practice and recap generation. Session steering stays in the session. Only a user-confirmed save from a recap creates a future preference.
- [x] **10.10** Verified same-area agent isolation and reset across SQLite relaunch on the iPhone simulator. The local endpoint fixture received the correct prior recap in a repeat conversation. SQLite tests also verify repurposing and rejection of stale source versions. [SQLite checks](../tests/integration/local-library.test.ts)

Completion gate: returning conversations have useful continuity, and the user controls lasting changes without hidden objective drift.

## 11. Implement the revisit and reminder loop

Prerequisites: Phases 09–10 and reminder scope resolved in 01.03.

- [x] **11.01** Save per-agent schedule settings and snooze in SQLite. Derive the next due date from the selected wall time, zone, and anchor.
- [x] **11.02** Advance the anchor only after a completed practice session with finalized user speech. SQLite tests cover empty and interrupted sessions.
- [x] **11.03** Show due agents and next-conversation suggestions independent of notification permission.
- [x] **11.04** Allow in-app schedules and a separate device alert opt-in. The explicit device alert action can request permission.
- [x] **11.05** Schedule one generic local notification per future occurrence. The simulator delivered a one-shot alert and kept the agent due afterward.
- [x] **11.06** Support snooze, cadence and zone edits, foreground reconciliation, and cancellation. Tests cover duplicate and overdue occurrences.
- [x] **11.07** Open agent detail for current notification responses and Agents for stale responses, without starting practice. Synthetic tap events verified both routes on the simulator.
- [x] **11.08** Verify denied permission, time zones and daylight-saving boundaries, restart, archive and restore, deletion and reset, and repeated scheduling. XCTest denied the real iOS prompt on a fresh simulator. The agent remained due in-app and iOS had no pending alert. [Verification evidence](development.md#verification-evidence)

Completion gate: users can return on their own or through an optional reliable reminder without notifications exposing their goals or starting capture.

## 12. Complete data controls and retention

Prerequisites: Phases 05–11. Retention and stale-result/deletion checks must already protect earlier work.

- [x] **12.01** Settings shows the AI connection, device permission status, transcript default, provider retention copy, and local data controls.
- [x] **12.02** Delete drafts from creation, transcripts or sessions from recaps, agents from detail, or the current library from Settings. Each action describes its scope and reports errors.
- [x] **12.03** Commit scoped removal atomically and stop affected audio and requests. Missing records and revised recap sources reject late writes. The reset marker blocks new writes while device cleanup runs.
- [x] **12.04** Purge transcript turns and citations and remove copied passages from the remaining summary. Session and agent deletion remove dependent records and reconcile alerts.
- [x] **12.05** Rebuild memory from remaining recaps and the revisit anchor from remaining qualifying sessions. Tests cover stale results after deletion.
- [x] **12.06** Expire inactive drafts on launch and foreground return. Activation and expiry remove setup draft content. Prune unreferenced brief and notes revisions while preserving current, edit, and session references. Reconcile interrupted sessions and pending recaps on startup, and clear expired recap sources on foreground return. Native speech streams buffers in memory and releases capture and playback resources on stop. [Simulator evidence](development.md#verification-evidence)
- [x] **12.07** Mark the SQLite reset and invalidate connection settings in one transaction. Relaunch resumes Keychain and alert cleanup and preserves the ID counter.
- [x] **12.08** Disconnect separately from data deletion. Cancel current inference, remove the local connection and key, and keep agents and history.
- [x] **12.09** Verify the SQLite directory’s backup exclusion on the simulator and show the configured provider’s separate retention in Settings.
- [x] **12.10** Verify discard and background cancellation during drafting, agent deletion during credential lookup, transcript deletion during recap generation, stale activation after reset, reset during recap generation and while speech stops, and relaunch with cleanup pending. Memory reset invalidates in-flight recap work. [Simulator and automated evidence](development.md#verification-evidence)
- [x] **12.11** Require explicit permission for the saved endpoint before sending user text. Support revocation while retaining the connection and keep synthetic testing available without approval. [Simulator evidence](development.md#verification-evidence)
- [x] **12.12** Put the iPhone retention, sharing, and deletion explanations in a local Privacy and data screen. Verify the Settings route with the embedded Release bundle and sharing status with VoiceOver. [Simulator evidence](development.md#verification-evidence)

Completion gate: retained data and derived context can be removed predictably, and completed deletion cannot be undone by asynchronous work.

## 13. Verify the complete MVP and harden failure paths

Prerequisites: Phases 07–12. Tests for critical behavior should have been added alongside their implementation; this phase integrates them.

- [x] **13.01** Map all 61 criteria in [features](features.md) and [agent creation](agent-creation.md) to implementation and verification. The [acceptance evidence](acceptance.md) identifies incomplete and unverified cases separately.
- [x] **13.02** Verify spoken creation with correction, typed setup, refinement, activation, all three session intentions, recaps, restart, and repeat conversations through native flows on the simulator. The fixtures use synthetic recognition and local inference responses. [Simulator evidence](development.md#verification-evidence)
- [ ] **13.03** Review live creation and conversation outputs for fidelity to goals, limited questioning, explanations, relevant follow-ups, and honest uncertainty. [Scripted simulator replay](creation-examples.md#simulator-replay) verifies app handling for the agreed examples. Live model output review remains open.
- [x] **13.04** Test instruction-like notes, fabricated draft and recap sources, requests for another agent’s data, attempted objective changes, and scores. Local fixtures verified request isolation and structured-output rejection. Free-form response quality remains in **13.03**. [Verification evidence](development.md#verification-evidence)
- [x] **13.05** Verify cross-agent context isolation, duplicate activation, stale source and event rejection, provider changes, credential origin binding, and zero stored transcript-off turns. [Simulator and automated evidence](development.md#verification-evidence)
- [x] **13.06** Exercise provider timeouts, unsupported parameters, rate and quota limits, malformed streams and JSON, unavailable local and secure storage, source loss, and context overflow with simulator fixtures and automated checks. [Verification evidence](development.md#verification-evidence)
- [ ] **13.07** Repeat physical-device audio tests on the supported device/OS matrix, including routes, calls, backgrounding, locks, forced termination, and poor networks.
- [x] **13.08** Audit text scaling, VoiceOver labels and focus, touch targets, contrast, reduced motion, captions, keyboard handling, and explicit audio states. Simulator checks covered native review and practice, maximum text size, keyboard entry and saving, the iOS Reduce Motion preference, and VoiceOver review traversal. [Verification evidence](development.md#verification-evidence)
- [x] **13.09** Verify reminders and data/credential controls end to end, including provider disconnect, full reset, and stale taps for missing agents. The simulator checked native scheduling, Keychain removal, and cleanup after relaunch. [Verification evidence](development.md#verification-evidence)
- [x] **13.10** Check local diagnostics, runtime state persistence, build artifacts, and crash output for exposed keys, turns, notes, goals, prompts, or recaps. The simulator audit found and fixed private data in the iOS HTTP cache. [Verification evidence](development.md#verification-evidence).
- [ ] **13.11** Measure latency, interruption, recap availability, cleanup, and user-side usage against Phase 01/04 targets. [Simulator timing](development.md#practice-and-recap-timing) covers finalized text to native playback, native stop, stream cancellation, and recap saves with reported fixture usage. Physical audio and live provider measurements remain open.
- [ ] **13.12** Fix release-blocking defects, rerun affected checks, and document remaining limitations. The current Release simulator checks, 169 automated tests, and 11 browser flows passed. Physical audio and live model checks still gate release. [Verification evidence](development.md#verification-evidence)

Completion gate: the supported product paths and material failure cases pass, with evidence for privacy, reliability, accessibility, and conversation quality.

## 14. Prepare distribution and deliver a pilot

Prerequisites: Phase 13 and the selected release path from Phase 01.

- [ ] **14.01** Finalize app identity, icon, splash assets, bundle identifiers, signing, version/build numbers, permission text, and required release configuration. The icon, light and dark launch screens, version 0.1.0, build 1, and permission text passed local Release simulator verification. Distribution signing and the registered bundle ID remain open. [Build evidence](development.md#verification-evidence)
- [x] **14.02** Verify clean local Debug and Release simulator builds, versioned SQLite migrations, and compatibility with installed local data. [Build commands and verification](development.md#clean-ios-simulator-builds).
- [ ] **14.03** Install the release candidate on isolated pilot test devices/data and verify the production configuration has no test credentials or shared inference keys. A fresh simulator installed the Release app with empty endpoint settings and passed the build artifact scan. Pilot devices remain open. [Build evidence](development.md#verification-evidence)
- [x] **14.04** Exercise migration failure recovery and app upgrades without losing accepted configurations or history. The simulator preserved the library across a failed upgrade and retry. The app stores data on-device and documents the absence of cloud restore. [Verification evidence](development.md#verification-evidence)
- [ ] **14.05** Prepare accurate local/provider privacy and retention copy, support contact, deletion/reset instructions, and distribution metadata. The pilot draft covers tester information, data controls, Apple distribution requirements, and published program pricing. The Release app includes the local Privacy and data screen. The publisher still needs to supply a support contact, confirm the signing team, and publish the policy URL. [Pilot draft](pilot.md)
- [x] **14.06** Write support guidance for provider outage, quota and authentication errors, local generation failure, reset failure, key rotation, source loss, and speech-device incompatibility. [Troubleshooting](troubleshooting.md)
- [x] **14.07** Provide **AI usage and diagnostics** in Settings with request statuses, response times, token counts, and a clear-history action. The simulator verified these controls and local persistence.
- [ ] **14.08** Create and distribute the pilot build through the selected private iOS channel. The source audit verified the project MIT license, checked for local data and credential patterns, and verified the in-app typeface and icon notices. Publication rights for the design references and actual pilot distribution remain open. [Source and assets](pilot.md#source-and-assets)
- [x] **14.09** Smoke-test clean install by connecting a provider, creating an agent, conversing with transcripts off, revisiting, opting into a reminder and transcript, disconnecting, and deleting test data. Verified on a new iPhone simulator with a Debug build and loopback inference fixture. [Verification evidence](development.md#verification-evidence)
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
