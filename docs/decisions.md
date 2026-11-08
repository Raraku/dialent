# Decisions and open questions

Updated 8 November 2026. Phase 1 scope decisions and the Phase 2 product specification are complete. Phase 3 implements the fixture client and local checks. Live-model evaluation, physical-device validation, and user testing remain pending; native installation needs the missing Xcode platform and an available phone. [Phase 1 decisions](phase-1-decisions.md) records the reasoning, provider sources, and boundaries. Working defaults below are implementation choices, not claims that the user explicitly selected every detail.

## Confirmed user direction

| Decision | Basis |
| --- | --- |
| React Native with Expo. | Explicit app requirement. |
| Build familiarity, retain familiarity, and prepare for speaking situations. | Three stated product goals. |
| Persistent agents around one primary knowledge area and related objective, with multiple conversations. | Explicit clarification. |
| Begin with the user's goal, flesh out a reviewable agent, and generate its prompt. | Central product distinction requested by the user. |
| Broad subjects, optional pasted notes, and explanations when needed before returning to conversation. | User direction and clarification. |
| No scoring in the MVP. | Explicit constraint, including no hidden mastery/readiness fields. |
| Document the app before building; start the implementation plan with Phase 1. | Requested sequence. |
| Minimize current costs; avoid unnecessary hosted user data. | Explicit Phase 1 constraint. |
| Use a single OpenAI endpoint for the MVP; leave other integrations for later. | Latest user direction, narrowing the original BYOK/provider investigation. |
| Plan an open-source app. | User confirmation; license/publication remain future work. |
| Save agents, notes, recaps, and memory on-device; make full transcripts optional. | User-selected retention direction. |

## Current working defaults

| Area | Working decision | Reason |
| --- | --- | --- |
| Release | Repartee working name, iOS first, English, local development then private pilot. | Preserves the existing initial boundary; device/OS support follows Phase 04. |
| Local identity | No Repartee account or sign-in. | The installation can own saved agents without hosted identity. |
| Storage | SQLite for structured content; SecureStore for the API key; no cloud sync/backup service. | Supports continuity without recurring operator infrastructure. |
| Transcript saving | Off by default for setup and practice; selected before each interaction. | Retains useful agent context without requiring raw dialogue storage. |
| Drafts | Save current structured draft; raw dialogue only if opted in, purged at activation/discard/expiry. Expire inactive drafts after 30 days during local cleanup. | Resumable creation without a hidden permanent transcript. |
| Recaps | Persist validated summaries; retry only while source exists. No exact quotes/turn links when raw source is not retained. | Makes transcript-off behavior honest and usable. |
| Prompt generation | A model proposes fields; local templates compile the reviewed brief into immutable instructions. | Goal fidelity and review without another generation call. |
| AI connection | One OpenAI-compatible text endpoint, API key, and model ID; default OpenAI URL, editable under Advanced. | Keeps BYOK while removing integration breadth. |
| Additional integrations | Defer ChatGPT sign-in, Anthropic/Claude adapters, model discovery, and multiple saved connections. | Explicit user scope reduction; no MVP spike or UI. |
| Voice | Local recognition → user's text model → native TTS; explicit turn controls/interruption. No silent cloud transcription. | Avoids requiring a hosted audio service; validate device coverage and experience. |
| Agent evolution | Explicit reviewed revisions; material repurposing creates a new memory epoch. | Session steering and memory cannot silently change purpose. |
| Return loop | Optional simple cadence and local notifications, off by default. | Supports refresh without scores or server push. |
| Cost/diagnostics | Target $0 recurring operator infrastructure, no app-funded inference, bounded local diagnostics and request controls. | Users own provider charges/quotas; local controls are not a guaranteed monetary ceiling. |

These decisions supersede the earlier sign-in, PostgreSQL/API/worker, server-supervised voice, mandatory transcript, and account-deletion proposals. No service was provisioned and no provider call or physical-device experiment was performed in Phase 1.

## Phase 2 product choices

- Review requires a coherent area/objective. Zero questions is valid; an unsure user can accept a clearly suggested objective. Personal background, dates, and notes remain optional.
- Review leads with purpose, approach, and first conversation. Details expand; acceptance applies to the entire visible revision.
- Direct edits and speech corrections invalidate older generation. Field origin is distinct from acceptance; no inferred ability fields exist.
- Today's steering stays in the session. An explicit future preference may enter inspectable memory; lasting purpose changes require an edit draft and review.
- Agent detail uses saved recap suggestions or the accepted brief. Browsing, prompt compilation, and ordinary local editing do not trigger inference.
- One connection form appears when AI is first needed. It returns to the user's saved goal rather than restarting onboarding.

Evidence: [creation contract](creation-contract.md), [12 worked cases and desk walkthrough](creation-examples.md), and [screen/component specification](design.md). These are design defaults and authored checks, not empirical user-validation results.

## Remaining gates

| Question | Required evidence or choice | Phase |
| --- | --- | --- |
| Do the specified creation flows work for people? | The [authored walkthrough](creation-examples.md) covers vague, specific, broad, unrelated, corrected, and returning cases. Verify real model behavior and user usefulness after implementation. | 06–07, 13–14 |
| Which license and contributor setup? | MIT, CONTRIBUTING, and SECURITY files now exist. Repository publication remains a separate action. | 03 implemented |
| Which devices can run the chosen stack? | The Expo SDK 58 / React Native 0.88.1 development build opens on the iPhone 17 Pro simulator with iOS 26.4. Physical recognition, playback, and audio route tests will determine the supported iPhone/OS range. | 04 |
| Does the OpenAI endpoint path work as specified? | The single adapter passes streaming, schema, errors, cancellation, and origin-bound key checks. | 04 |
| What are actual latency, context, and usage limits? | Record a reference endpoint/model, current price assumptions, request allowance, and measured samples. No paid-test budget is assumed. | 04 |
| Are retention promises true? | No hidden raw storage, source-loss handling, backup exclusion, key removal, and restart-safe deletion/reset. | 05, 09, 12 |
| What provider data policies apply? | Show selected service/destination, verify the configured service disclosure before pilot, and avoid blanket custom-endpoint guarantees. | 05, 12, 14 |
| Which distribution channel and associated expenses? | Confirm signing/build/pilot requirements before distribution; public launch is a separate gate. | 14 |

## Scope-change rules

The agent is the lasting product object; a topic describes its subject and a session is one conversation. Build, Refresh, and Prepare are approaches, not separate agents or ability levels.

If native speech fails on the intended device range, record the evidence and resolve the release boundary or speech approach before implementing the full voice flow. Do not quietly add a paid cloud recognizer. The OpenAI endpoint path and useful spoken conversation are required. Additional integrations stay deferred.

Cloud sync, provider-funded credits, hosted analytics, retrieval, sharing, raw prompt editing, and autonomous tasks need separate scope decisions. Scoring is not an assumed later phase. The ordered work and completion gates are in [MVP implementation plan](mvp-plan.md).
