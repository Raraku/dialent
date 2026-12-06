# Local data model and service contracts

Phase 1 replaces the proposed server API with local TypeScript services and SQLite repositories. There is no User/authentication table or Repartee account. One installation owns its local data; the inference configuration does not own agents. Exact schemas and migrations are implementation work.

## Entities

| Entity | Main fields | Purpose and rules |
| --- | --- | --- |
| AppSettings | transcript_saving_default, schema_version, reset_pending, next_id | Transcript saving defaults off. The reset marker gates access until device cleanup succeeds. The ID counter survives reset. |
| EndpointConfig | singleton_id, base_url, model_id, credential_ref, capabilities, revision, validation_state | One OpenAI-compatible endpoint; metadata only, with its key in SecureStore. No provider type, saved list, or OAuth fields. |
| Agent | id, name, active_brief_revision_id, current_notes_revision_id, archived_at, memory_epoch, created_at, updated_at | Persistent partner with one accepted primary area/objective. |
| AgentDraft | id, target_agent_id, base_brief_revision_id, state, revision, opening_goal, proposed_brief, notes, field_provenance, protected_paths, unresolved, next_question, pending_goal_options, save_transcript, activated_agent_id, updated_at | Creation or edit proposal. Its structured state is resumable without raw dialogue. |
| AgentEditDraft | agent_id, id, baseRevision, revision, brief, updatedAt | One saved edit proposal per agent. Applying the exact reviewed revision publishes a new immutable brief and removes the proposal in one transaction. |
| DraftTranscript | draft_id, ordered messages with kind and text | An optional SQLite row for an opted-in creation draft. Deleting the draft cascades to its transcript. |
| AgentBriefRevision | id, agent_id, revision, brief, field_provenance, compiled_prompt, template_version, renderer_version, drafting_model, config_hash, created_at | Immutable accepted instructions. Provenance is compact and contains no hidden transcript. |
| AgentNotesRevision | id, agent_id, revision, text, created_at | Immutable notes; current notes can change without rewriting past sessions. |
| Session | id, agent_id, brief_revision_id, notes_revision_id, memory_epoch, memory_sources, memory_preference_ids, saved_preferences, intention, focus, scenario, target_minutes, status, end_reason, started_at, ended_at, active_seconds, generation, save_transcript, transcript_deleted, source_revision, coverage, finalized_user_turn_count | Fixed purpose and provider/model metadata. Each memory preference is saved with its source session. Later sessions pin IDs rather than copying the text. |
| TranscriptTurn | id, session_id, request_id, sequence, role, final_text, delivery_state, played_until | Durable only for opted-in sessions. Partial captions are never durable. No raw audio field. |
| SessionRecap | id, session_id, state, covered, takeaways, revisit_questions, next_conversation, expression_suggestion, coverage, evidence_mode, source_turn_ids, source_revision, generation_version | Structured recap with no scores. Turn references exist only when the turns are retained. |
| AgentMemory | agent, compatible brief revision, memory epoch, recap sources, concepts, questions, coverage, explicit preferences | Read-time projection of up to three saved recaps and four saved preferences. The underlying records and epoch are stored in SQLite. |
| Reminder | agent_id, enabled, notify, cadenceDays, localTime, timeZone, enabledAt, snoozedUntil, revision | SQLite stores the schedule. The due date is derived from the anchor. iOS stores the occurrence key as the notification identifier. |
| WorkItem | id, kind, source_ids, source_revision, memory_epoch, operation_generation, state, attempts | Optional durable metadata for reconstructible recap/memory work; never a raw prompt, transcript, or credential payload. |
| InferenceActivity | purpose, started_at, elapsed_ms, output_limit, outcome, code, http_status, transport, input_tokens, output_tokens | Up to 100 attempted requests in local SQLite. Each token count is optional. Clearing diagnostics or resetting data invalidates records from requests already in flight. |

The versioned AgentBriefV1 contract contains name, knowledge_area, primary_objective, scope, optional starting_point, approach.preferences, default_intention, optional scenario, and first_conversation.focus/opening_question. Exact fields, limits, draft outputs, provenance, and protected-edit rules are defined in [creation contract](creation-contract.md). Area and objective are required. Scenario may contain situation, audience, ai_role, position, and event_date; it does not create a calendar event. See [agent creation](agent-creation.md).

The activation transaction keeps a receipt keyed by draft ID and reviewed revision. End uses the session ID and terminal status to handle repeats. An in-process retry reuses the first close time and duration after a failed write. Transcript removal sets a deletion flag and advances the recap source revision. Session and agent deletion remove their sources in the same transaction, and IDs are never reused. Full reset keeps a durable marker until Keychain and alert cleanup finish. Recap recovery stores status and source revision. Request generations and volatile source text stay in memory. The bounded usage ledger stores request status, time, and available counts.

## Relationships and invariants

- Agents have separate briefs, notes, sessions, memory, and reminders even when they cover the same subject. There is no global topic memory.
- A session references fixed accepted brief and notes revisions. Notes saves check the revision opened in the editor. Practice setup ties notes consent to the displayed revision and clears that choice when notes change. Starting with notes checks the selected revision again inside the transaction that creates the session. Publish purpose and notes changes after active practice ends. Model outputs cannot publish brief revisions.
- Each accepted brief revision stores a SHA-256 fingerprint of the exact compiled prompt. Revisions keep compact field origins and the configured model ID when a proposal contributed. A legacy revision keeps its exact prompt and any unknown model or date stays empty.
- The API key is retrieved only for the configured endpoint origin. Removing/replacing a credential never deletes an agent or silently switches providers.
- Endpoint metadata records explicit text-sharing permission for the normalized saved URL. Earlier records default to sharing off. Replacing the URL, disconnecting, or resetting clears the permission. Key rotation for the same endpoint preserves it.
- One setup/practice interaction exists per installation. The local coordinator serializes ownership of the microphone and response stream.
- Stable local turn/request IDs and generation numbers reject duplicates and late events. Client events are the application source of truth; there is no server authority or multi-user trust boundary.
- `save_transcript` is fixed at interaction start. Off means no raw turns in SQLite, files, persisted state, work items, logs, or stored runtime snapshots.
- Ready recaps can persist without raw turns. `evidence_mode` is `retained_turns`, `validated_ephemeral`, or `source_deleted`; only the first has navigable source IDs.
- Memory uses eligible ready recaps within the current memory epoch, preserving partial coverage. It never depends on retaining the whole transcript.
- No entity contains proficiency, mastery, correctness percentage, readiness, or another user score.

## Draft lifecycle

```text
collecting <-> reviewable
reviewable -> compiling -> activated
compiling -> reviewable (failure preserves draft)
collecting | reviewable -> discarded | expired
```

Reviewable means local validation finds a coherent area and objective. Review freezes a finalized draft revision after stopping capture. Activation takes that revision and an operation ID, compiles locally, and atomically publishes the agent plus accepted configuration/initial notes. A stale revision fails visibly; retries return the same result.

Edit drafts also check target_agent_id and base_brief_revision_id. A delayed generation result may update only the revision that requested it. User corrections always invalidate older generation. Failed or cancelled generation retains the current structured draft.

When saving is off, reopening setup resumes from the saved fields, constraints, and unanswered question, not the exact conversation. The explicitly saved opening goal and pasted notes are draft fields, distinct from automatic dialogue retention; purge opening_goal after activation along with draft-only content. Do not promise recovery of unsaved/unprocessed speech. Draft message IDs may be transient validation aids; accepted provenance must not retain dangling source links or dialogue copies.

The retention choice uses Settings as its starting value. The draft fixes the choice when it is first saved or spoken setup begins. With saving enabled, **Saved setup transcript** shows submitted goals, answers, and goal choices alongside the guide’s displayed questions. The app keeps at most 64 messages and offers manual refinement when the transcript is full. Retained messages stay separate from structured fields and the provider request. Upgrading earlier drafts leaves their transcripts off.

Activated drafts purge raw messages even if saving was enabled. Discard/expiry deletes draft content and cancels generation. Clean up inactive drafts after 30 days on the next app launch/foreground. Retain only content-free activation receipts as needed. No background task is required to run at the exact expiry instant.

Material repurposing starts a new memory epoch after explicit review. Minor wording/approach changes can keep compatible memory. Existing history remains visible under its historical brief revision.

An edit starts from the accepted brief. Saving the draft or opening review persists the structured candidate. An optional AI proposal sends the current candidate and the typed change request. The request stays in memory in Repartee. A draft tied to an older accepted revision must be discarded before starting another edit. Edit drafts expire after 30 inactive days on launch or return to the foreground.

## Session lifecycle

Durable status is separate from transient audio and recap state.

```text
created -> connecting -> active <-> paused
created -> cancelled
connecting -> failed | cancelled
active | paused -> completed | interrupted
```

Completed means intentionally ended or ended at a duration cap, not that the user learned the area. Interrupted means unexpected termination or expired pause. Failed means startup never reached active. A completed revisit requires completed status and at least one finalized user turn; persist its count even when text retention is off. Only completed revisits advance reminder cadence.

Lost network or a native audio interruption pauses capture and permits explicit recovery with a new generation. Resume uses available context and never silently resubmits an earlier request. Active practice continues through backgrounding and screen lock. After process restart, mark unfinished sessions interrupted and offer a new conversation.

A bounded final-event drain freezes source_revision and coverage for recap generation. Late events from cancelled/older generations are discarded. Do not regenerate recaps indefinitely as events trickle in. Coverage records what was available/delivered, independently of whether those turns were persisted.

## Recap availability and retention

| Source condition | Recap state and behavior |
| --- | --- |
| No finalized user speech | `not_applicable`; no fabricated conversation summary. |
| Eligible source available | `pending` while the foreground coordinator generates and validates. |
| Valid result | `ready`, persisted with coverage and generation metadata. |
| Failure with source still available | `failed_retryable`; one repair attempt, then user-controlled retry within limits. |
| Raw source lost before success | `unavailable_source_lost`; no later retry offered. |

With transcript saving off, source turns stay in memory until success, dismissal, process death, or five minutes after session end. Backgrounding cancels inference. On foreground return, the app clears expired turns and updates recap availability even if a suspended timer has yet to run. Navigating to another screen while foregrounded need not cancel generation. On success, validate against the in-memory source, persist concise paraphrases and coverage, then clear raw text. Do not persist a reconstruction payload.

With saving on, retain finalized turns and allow an explicit retry after restart. Work metadata can refer to them but cannot duplicate them. Ready recap evidence points only to available same-session turns and respects assistant delivery. Deleting just the transcript preserves the recap but removes its transcript links and any verbatim source quotations, and sets evidence_mode to source_deleted. Label it as a saved summary whose source is no longer retained. Future recap regeneration is unavailable after deleting the source. Invalidate memory derived from a changed recap version; regenerated memory contains concepts and preferences, never copied dialogue.

A transcript-off recap uses `validated_ephemeral`, contains no exact quoted exchanges or turn navigation, and does not imply the raw source still exists. A paraphrased expression suggestion can survive when it was validated before source disposal. Never infer understanding just because an explanation was spoken.

The practice runtime drains final recognition for up to 750 ms on End and freezes the turn sequence before closing the session. Recap generation uses a bounded source window and marks coverage partial when turns fall outside it or delivery was interrupted. The [validator](../src/services/recaps/generate.ts) checks cited turn IDs and speaker roles and rejects quoted markup and common scoring language. It can save a valid recap while omitting an invalid optional expression suggestion.

## Memory, deletion, and reset

Conversation memory uses up to two concepts and two revisit questions from each of the three latest eligible recaps. It retains each source’s coverage, including partial coverage. It comes from the same agent and epoch and costs no inference request to assemble. New sessions record source IDs and recap versions. When a source changes or the memory block exceeds the session context limit, practice falls back to the accepted brief and any selected notes. Pre-versioned saved recaps are treated as version 1.

Users can save up to four preferences of 200 characters from completed or interrupted conversations with finalized speech. The recap screen saves the explicitly entered text with its source session. Future practice includes compatible preferences when they fit the context limit. Session deletion, removal from memory, memory reset, and repurposing erase the associated preference text. Transcript-only deletion keeps separately saved preferences.

A memory reset increments the epoch, clears existing memory, and invalidates work from earlier epochs. Earlier sessions remain visible but cannot re-enter memory. End active interactions using the removed memory. New eligible sessions can build fresh continuity.

Deleting a session cancels its work, deletes its transcript/recap, invalidates dependent memory, and excludes it from future context. Rebuild only from remaining eligible recaps, with source/version checks before commit. Other sessions may contain their own actual discussion of similar ideas; they are separate user-visible records, not hidden copies of the deleted memory. Do not save full runtime context snapshots that can reintroduce removed material.

When the latest qualifying session is deleted, the preceding qualifying session’s end time becomes the revisit anchor. For older records without an end time, the app estimates it from the start time and recorded active duration.

Deleting an agent cascades to drafts, brief/prompt/notes revisions, sessions, transcripts, recaps, memory, reminders, and related work. The app prunes unreferenced historical revisions when it opens and in the same transaction as a change that removes their last reference. Current agent revisions, saved edit bases, and revisions pinned by practice sessions are retained. Missing or pending-deletion records are ineligible for generation commits. Local IDs are never reused.

Deleting all local data stops audio/inference, cancels notifications/work, clears all credentials including orphaned secure entries, and removes content, preferences, and endpoint metadata. Reset must be restart-safe: if interrupted, complete pending cleanup before allowing new work. There is no account deletion endpoint. Local deletion cannot retract text already sent to an inference provider or guarantee forensic erasure from external device backups; backup exclusions and honest copy are Phase 12 requirements.

SQLite commits removal of the current library and sets `reset_pending` in the same transaction. On startup, the app retries deletion of the saved Keychain item and its pending and delivered alerts before opening the library. A failed device operation leaves the marker available for retry.

Disconnecting removes the configured key and cancels inference; retained agents remain usable after the connection is configured again. Provider-side revocation, when supported, is separate from local cleanup. A local disconnect must not be described as revoking credentials at the provider if it only deletes local copies.

## Reminder semantics

An optional weekly interval is a convenience default. Store calendar-day cadence, local time, and an IANA zone chosen by the user. Traveling does not silently change the chosen zone. A zone edit recalculates the schedule. For daylight-saving gaps choose the next valid local time; for repeated times choose the first occurrence.

The app can show a due revisit without device permission. A schedule starts at seven calendar days and 18:00 in the device’s current zone. Users can change the interval, time, and zone, and separately opt into device notifications. Snooze moves a due revisit to tomorrow at the selected local time.

The anchor is the latest completed revisit, or the initial enable date if no qualifying session exists. Schedule one next notification. An ignored reminder stays due in-app without repeat alerts. Snooze sets one replacement date. Completing another qualifying session establishes a new anchor; changing cadence/time clears snooze.

If reconciliation yields a past date, show due status and let the user select a future alert instead of immediately firing a catch-up notification. Store an occurrence key per agent/revision/date and cancel obsolete schedules. Reconcile on startup, foreground, completed sessions, and settings changes. Delete/archive/reset cancels notifications; restore does not re-enable them. A stale tap opens Agents safely without recording.

## Local service contracts

These are in-process boundaries, not HTTP endpoints. Validate inputs/revisions at the service layer and use SQLite transactions where multiple records change. Paginate history locally. Return stable errors without secrets.

| Service operation | Contract |
| --- | --- |
| Endpoint.save / validate / disconnect | Update the singleton revision, bind the key to its origin, test explicitly, and preserve agents on disconnect. |
| Drafts.create / list / read / submit / edit | One sequenced revision stream for spoken and typed setup; retain structured drafts and only permitted raw text. |
| Drafts.activate | Publish exactly the reviewed revision once, with an operation ID and base-revision check for edits. |
| Drafts.discard | Cancel its work/capture and delete content. |
| Agents.list / read / archive / restore / delete | Local management and cascading deletion. Behavioral edits use a draft. |
| Agents.updateNotes | Create a revision; reject publication during active practice. |
| Memory.read / reset / rebuild | Respect source recap versions, epoch, and deletion boundaries. |
| Sessions.start / pause / resume / interrupt / end | Enforce one interaction, fixed revisions/provider, local limits, and immediate audio cleanup. |
| History.list / read / readTurns | Return metadata/recaps and only existing opted-in turns; explain unsaved transcript state. |
| Recaps.retry | Allowed only when valid source remains; no hidden startup inference. |
| Sessions.deleteTranscript / delete | Distinct source-only versus full-session deletion with derived-data cleanup. |
| Reminders.update / reconcile | Canonical local schedule, revision, and occurrence deduplication. |
| Data.resetAll | Restart-safe local purge, credential removal, cancellation, and reset. |

Normalized in-process events include draft.updated, generation.failed, recognition.partial/final, response.delta/completed/failed, playback.progress/stopped, session.paused/ended, and recap.updated. Events carry interaction ID, request/generation ID, and sequence. They cannot bypass revision/retention/deletion checks. No provider webhook receiver, remote ownership API, or durable server job protocol is required.
