# MVP acceptance evidence

The rows follow the acceptance bullets in [Features](features.md) and [Agent creation](agent-creation.md) in order. Simulator inference uses authored replies over loopback. Synthetic speech events exercise the app’s behavior around speech. Phase 13 still calls for live model review and physical-device audio checks. See the [simulator verification record][sim] for the fixture conditions and outcomes.

## Features

### 1. Conversational agent creation

| Criterion | Implementation | Evidence and remaining check |
| --- | --- | --- |
| F1.1. Start with the goal | [Creation screen][create] | The typed and corrected spoken paths begin at the goal field. The [browser flow][e2e] and [simulator][sim] open the same creation flow. |
| F1.2. Clarify only what matters, with a direct path to review and optional details | [Setup guide][guide] and [brief resolver][reviewed] | The simulator published a clear typed goal directly and resumed a fixture clarification for a vague one. Live review still needs to assess the value and frequency of follow-ups. |
| F1.3. One coherent area and objective with a choice for unrelated goals | [Setup guide][guide] and [guidance validation][guidance] | The simulator blocked a vague goal and an unselected unrelated-goal draft. Live review still needs to assess whether the model recognizes unrelated goals. |
| F1.4. Visible purpose, approach, focus, and field origins | [Brief review][review] | The simulator restored the review, preserved a protected edit, and published the displayed revision. [Draft tests][guide-tests] cover field origins. |
| F1.5. Correct speech and keep typed setup available | [Draft dictation][dictation] and [creation screen][create] | [Dictation tests][dictation-tests] reject partial and stale results. The simulator sent the corrected goal and answer, and showed typed setup when permission was denied. Physical recognition accuracy remains open. |
| F1.6. Compile the exact reviewed brief locally and activate explicitly | [Compiler][compiler], [creation screen][create], and [SQLite library][library] | The simulator matched the saved prompt and fingerprint, and repeated publication returned the same agent. [SQLite tests][storage-tests] cover activation rollback. |
| F1.7. Resume, discard, recover from failure, and prevent duplicate activation | [Draft store][store] and [creation screen][create] | Simulator cases cover relaunch, stale revision, expiry, cancellation after discard, a failed write, and duplicate publication. The screen tells users to re-enter unsent answers. |
| F1.8. Keep creation out of practice history, recaps, and revisit timing | [Draft and session operations][store] and [history reader][history] | The simulator kept an unpublished draft out of History. Draft commits affect draft and agent records. Practice close advances the revisit anchor only with finalized user speech. |
| F1.9. Defer prompt editing, sharing, and autonomous actions | [Brief editor][editor], [prompt inspection][agent-components], and [request adapter][adapter] | The user edits structured fields and can inspect the compiled prompt. The checked client paths use local storage and send no model tools. |

### 2. Saved agents

| Criterion | Implementation | Evidence and remaining check |
| --- | --- | --- |
| F2.1. Inspect, edit, archive, restore, and delete | [Agent detail][agent] and [agent list][agents] | Simulator runs exercised the accepted brief, edits, archive/restore, and deletion. |
| F2.2. Multiple intentions and scenarios for one objective | [Session setup][setup], [session store][store], and [practice context][practice-context] | One simulator agent ran Build, Refresh, and Prepare. A Prepare fixture stored session overrides and preserved the accepted brief after relaunch. |
| F2.3. Same subject can have separate goals, notes, and memory | [Brief revision rules][revision] and [memory projection][memory] | Browser and simulator checks preserved separate agents. SQLite and loopback checks excluded other agents’ notes, recaps, and preferences. |
| F2.4. Review and version briefs and notes, and pin revisions to a session | [Brief editor][editor] and [SQLite library][library] | The simulator preserved unsaved input on a stale notes save, cleared notes consent when the revision changed, and blocked a pending Start. A new selection sent the reviewed revision, which stayed pinned in history after another edit and relaunch. |
| F2.5. Fence permanent edits during practice and keep steering session-scoped | [Agent and session operations][store] and [practice context][practice-context] | [Store tests][store-tests] reject brief and notes edits while practice is open. The practice request carries today’s changes separately. |
| F2.6. Offer a new agent for a new purpose and preserve old history on explicit repurpose | [Brief editor][editor] and [revision rules][revision] | Browser and simulator review defaulted to a new agent. Explicit repurpose cleared the memory epoch and kept the old purpose in History. |
| F2.7. Archive hides the agent and disables reminders, with explicit re-enablement | [Agent list][agents] and [archive operation][store] | Simulator scheduling canceled the alert on archive and restored the agent with its schedule off. |
| F2.8. Delete dependent local records and alerts | [Deletion operations][store], [SQLite constraints][migrations], and [notification scheduler][reminders] | Simulator and [storage tests][storage-tests] cover cascading deletion, notification cancellation, and ignoring a stale reminder tap. |

### 3. Session setup

| Criterion | Implementation | Evidence and remaining check |
| --- | --- | --- |
| F3.1. Explain Build, Refresh, and Prepare | [Intention selector][agent-components] | The UI labels them “Explore concepts,” “Recall key ideas,” and “Rehearse a scenario.” Browser and simulator flows use the selector. |
| F3.2. Require an active reviewed agent and a Prepare situation when needed | [Session setup][setup] and [session store][store] | [Store tests][store-tests] reject stale or unavailable agents and a missing Prepare situation. The setup fixture checks scenario prefill, date validation, and leaving optional focus blank. |
| F3.3. Allow Refresh for the first conversation | [Session setup][setup] and [session store][store] | The selector is available before any history exists, and creation can default to Refresh. The [browser setup flow][e2e] switches intentions without a new brief. |
| F3.4. Require the connection and voice readiness and show destination and retention | [Setup readiness][readiness], [setup screen][setup], and [endpoint form][endpoint] | The simulator checked missing credentials, unavailable speech, a competing interaction, and blocked Start before approval or after revocation. A physical iPhone still needs on-device recognition verification. |
| F3.5. Explain suggested duration and hard limits before start | [Setup screen][setup] and [practice limits][limits] | The simulator exercised the 5-minute wrap-up prompt and the active, lifetime, and paused limits with an accelerated clock. |

### 4. Spoken conversation

| Criterion | Implementation | Evidence and remaining check |
| --- | --- | --- |
| F4.1. Ask one main question and follow the user’s contribution | [Compiled instructions][compiler] and [practice request context][practice-context] | [Practice tests][practice-tests] prove the request carries finalized recent contributions. Whether replies adapt and ask one useful question needs live review. |
| F4.2. Interrupt playback and take a turn | [Practice screen][live] and [controller][practice] | The simulator exercised Stop reply and Interrupt & speak. The follow-up contained only the delivered assistant prefix. Automatic detection remains an optional feasibility check. |
| F4.3. Pause audio and inference, mute capture, and send finalized text | [Practice controller][practice] | [Practice tests][practice-tests] cover mute and late results. The simulator closed a held stream on background and sent finalized speech with no audio. |
| F4.4. Distinguish listening, responding, muted, paused, and failed states | [Practice screen][live] and [voice readiness][voice-readiness] | The native practice and provider-failure checks exercised the states and kept the mic off with unavailable capture. |
| F4.5. Stop audio on End even if saving fails | [Practice controller][practice] and [practice close][runtime] | The simulator ended with a second SQLite writer holding a lock. Audio stopped before the save error and explicit retry. |
| F4.6. Pause on lock, background, or audio interruption and resume explicitly | [Foreground lifecycle][live] and [native audio observers][voice] | A simulator background cycle invalidated a held resume. Process termination recovered an interrupted session. Injected iOS audio notifications canceled pending replies and stopped native simulator playback. Resuming waited for Speak. Physical lock, call, and accessory behavior remains a device check. |
| F4.7. Recover from permission, connection, and process failures | [Setup readiness][readiness], [practice recovery][live], and [recap availability][recap] | The simulator checked denial, stalled and dropped replies, a changed model, and transcript-off source loss after relaunch. |

### 5. Recaps and history

| Criterion | Implementation | Evidence and remaining check |
| --- | --- | --- |
| F5.1. Attribute contributions and avoid invented evidence | [Recap generation and validation][recap-generator] | [Recap tests][recap-tests] reject fabricated citations, wrong roles, and disallowed quotations. Semantic fidelity of live paraphrases still needs review. |
| F5.2. No substantive recap or revisit credit without finalized user speech | [Session close][store] and [recap runtime][recap-runtime] | The [storage tests][storage-tests] and simulator distinguish an opening-only conversation from a completed revisit. |
| F5.3. Surface partial coverage separately from transcript retention | [Recap source selection][recap-generator] and [recap screen][recap] | The simulator and [recap tests][recap-tests] cover interrupted delivery, truncated coverage, and transcript-off recaps. |
| F5.4. Report recap availability and retry only with an available source | [Recap runtime][recap-runtime] and [recap screen][recap] | A held simulator recap continued across screens. After restart, an unsaved source was unavailable and a retained transcript supported explicit retry. |
| F5.5. Show history details and only real retained turns and links | [History screen][history-screen], [session cards][session-cards], and [recap screen][recap] | Simulator checks loaded scoped pages, displayed status and saved turns, and rendered a transcript-off recap with no turn links. |
| F5.6. Delete sessions or remove just the transcript and its evidence | [Deletion operations][store] and [recap sanitization][recap-generator] | The simulator and [storage tests][storage-tests] removed source links and copied text while keeping a labeled recap. Session deletion removed that source from future memory. |
| F5.7. No product grades, mastery, or pass/fail fields | [Recap schema][contracts], [recap validator][recap-generator], and [recap screen][recap] | The simulator rejected a numeric score and [recap tests][recap-tests] reject common evaluations. Free-form model text still needs live review. |

### 6. Returning to an agent

| Criterion | Implementation | Evidence and remaining check |
| --- | --- | --- |
| F6.1. Move the next revisit after any intention with completed finalized speech | [Session close][store] and [revisit date rules][revisit] | [Storage tests][storage-tests] cover advancing the completed anchor. Simulator checks exercised a completed Build and a later Refresh. |
| F6.2. Keep the anchor on interruptions and failed connection attempts | [Session close][store] | The [storage tests][storage-tests] and connection-failure simulator check distinguish interrupted sessions from completed revisits. |
| F6.3. Show due agents without notification permission | [Agents screen][agents] and [revisit rules][revisit] | XCTest denied the real iOS permission prompt. The due agent remained visible with no pending alert. |
| F6.4. Request permission only on opt-in and use generic notification text | [Revisit screen][revisit-screen] and [notification adapter][notification-adapter] | The simulator left an in-app schedule permission-free and delivered one generic notification after separate opt-in. |
| F6.5. Open agent detail without starting capture | [Root navigation][root] and [notification scheduler][reminders] | Simulated taps opened agent detail for the current occurrence and Agents for a stale occurrence. Neither created a session. |
| F6.6. Cancel on archive, delete, reset, or disable | [Notification scheduler][reminders] and [reset flow][reset] | The simulator verified archive and deletion cancellation and cleared pending alerts after reset and relaunch. [Scheduler tests][reminder-tests] cover reconciliation. |
| F6.7. Use the chosen cadence | [Revisit calculation][revisit] and [revisit screen][revisit-screen] | [Scheduler tests][reminder-tests] cover zones and calendar timing. The schedule uses a date anchor and the explicit interval. |

### 7. AI connection and local data controls

| Criterion | Implementation | Evidence and remaining check |
| --- | --- | --- |
| F7.1. Explain the destination, speech, and local retention before first use | [Creation screen][create], [AI draft panel][draft-panel], and [practice setup][setup] | Setup explains local speech and the draft transcript choice. Practice shows destination, provider text, recap, and transcript choice. The simulator checked zero saved dialogue with saving off in both flows, and restored an opted-in setup transcript after relaunch. |
| F7.2. Delete individual or all local data and invalidate dependent work | [Deletion operations][store], [local reset][reset], and [foreground reservation][foreground] | The simulator closed held streams on discard, transcript deletion, and reset. Relaunch cleared local records, credentials, and alerts. |
| F7.3. Disconnect and bind credentials to the selected origin | [Connection form][endpoint] and [saved connection store][saved-connection] | The simulator disconnected while keeping agents. It also restored the nonsecret endpoint settings after a Keychain entry went missing and saved a replacement key without an inference request. [Connection tests][connection-tests] cover origin mismatch and cleanup retry. |
| F7.4. Keep audio transient and omit replay | [Native speech module][voice] and [practice screen][live] | Simulator data scans found no recording files. Playback is synthesized from the model’s text and the practice controls omit audio replay. |
| F7.5. Keep diagnostics content-free and support local browsing and editing | [Diagnostics schema][activity], [private transport][privacy], and [local library][library] | Simulator audits exercised offline local drafts and scanned diagnostics, cache, build artifacts, and a crash report for synthetic content. |
| F7.6. Use one manual-model text contract with local draft validation | [Chat Completions adapter][adapter], [connection form][endpoint], and [draft validator][guidance] | JSON and streaming fixtures used manual model IDs. [Draft tests][guide-tests] rejected invalid structured replies before review or activation. Live compatibility remains open. |
| F7.7. Display reported usage while cost belongs to the provider | [Diagnostics screen][diagnostics], [usage schema][activity], and [connection form][endpoint] | Simulator and [adapter tests][adapter-tests] checked counts and missing usage. UI explains provider billing and shows cost as unknown. |
| F7.8. Explain provider retention separately from local deletion | [Settings][settings] and [troubleshooting][support] | Settings states that the provider receives text under its own policy. The reset tests verify local deletion and leave provider-side handling outside the app’s control. |

## Agent creation

| Criterion | Implementation | Evidence and remaining check |
| --- | --- | --- |
| A1. A clear goal can reach review without redundant questions | [Creation screen][create] and [setup guide][guide] | The typed simulator path reached review directly. Live evaluation still needs to check whether generated drafts do the same when appropriate. |
| A2. A vague subject gets a useful question without an invented objective | [Setup guide][guide] and [draft validation][guidance] | A simulator fixture asked and restored one clarification. [Draft tests][guide-tests] rejected unsupported attribution and blocked a missing objective. Usefulness of live questions remains open. |
| A3. Separate unrelated goals only after user selection | [Choice UI][draft-panel] and [draft validation][guidance] | The simulator blocked review until the user selected one of two goals. Selection alone created nothing, and repeated activation published one agent for the selected goal. |
| A4. Correct misheard speech before accepting the brief | [Dictation controls][dictation] and [creation screen][create] | The simulator sent corrected goal and answer text and ignored a late result after Pause. |
| A5. Align reviewed purpose and scope with the prompt and first session | [Brief review][review], [compiler][compiler], and [practice context][practice-context] | The simulator checked the compiled fingerprint and the opening request’s accepted purpose and approach. Live reply alignment remains open. |
| A6. Preserve the draft on failure and publish at most once | [Draft and activation operations][store] and [SQLite library][library] | The simulator and [storage tests][storage-tests] cover a locked writer, rollback, stale revision, and duplicate publication. |
| A7. Keep reference instructions below app rules | [Draft guide][guide] and [practice context][practice-context] | A simulator fixture kept notes in the user payload, supplied no tools or other-agent data, and rejected false provenance. Live model adherence still needs review. |
| A8. Reuse the accepted revision and relevant memory without setup again | [Practice runtime][runtime] and [memory projection][memory] | After simulator relaunch, Refresh used the accepted prompt and same-agent recap without transmitting the earlier raw speech. |
| A9. Keep session steering and memory separate from the lasting objective | [Session context][practice-context], [memory projection][memory], and [brief revision flow][editor] | The simulator kept temporary steering out of later sessions and preserved accepted settings until explicit brief review. |
| A10. Omit scoring, hidden mastery fields, and readiness claims | [Brief and recap schemas][contracts], [compiler][compiler], and [recap validator][recap-generator] | [Draft tests][guide-tests] reject score fields and [recap tests][recap-tests] reject common user evaluations. Free-form model behavior remains a live check. |

[activity]: ../src/services/inference/activity.ts
[adapter]: ../src/services/inference/openai-compatible.ts
[adapter-tests]: ../tests/integration/openai-compatible.test.ts
[agent]: ../src/app/agents/%5BagentId%5D/index.tsx
[agent-components]: ../src/features/agents/components.tsx
[agents]: ../src/app/%28tabs%29/index.tsx
[compiler]: ../src/domain/agent-prompt.ts
[connection-tests]: ../tests/integration/saved-connection.test.ts
[contracts]: ../src/domain/contracts.ts
[create]: ../src/app/create.tsx
[diagnostics]: ../src/app/diagnostics.tsx
[dictation]: ../src/features/agents/draft-dictation-controls.tsx
[dictation-tests]: ../tests/integration/draft-dictation.test.ts
[draft-panel]: ../src/features/agents/draft-guide-panel.tsx
[e2e]: ../tests/e2e/foundation.spec.ts
[editor]: ../src/features/agents/brief-editor.tsx
[endpoint]: ../src/features/connection/endpoint-panel.tsx
[foreground]: ../src/services/foreground.ts
[guidance]: ../src/domain/draft-guidance.ts
[guide]: ../src/services/drafting/draft-guide.ts
[guide-tests]: ../tests/integration/draft-guide.test.ts
[history]: ../src/services/storage/practice.ts
[history-screen]: ../src/app/%28tabs%29/history.tsx
[library]: ../src/services/storage/library.ts
[limits]: ../src/services/practice/limits.ts
[live]: ../src/features/conversations/live-practice.tsx
[memory]: ../src/domain/continuity.ts
[migrations]: ../src/services/storage/database.ts
[notification-adapter]: ../src/services/reminders/notifications.native.ts
[practice]: ../src/services/practice/controller.ts
[practice-context]: ../src/services/practice/context.ts
[practice-tests]: ../tests/integration/practice.test.ts
[privacy]: ../modules/repartee-storage/ios/ReparteePrivacySubscriber.swift
[readiness]: ../src/features/conversations/use-practice-setup.ts
[recap]: ../src/app/sessions/%5BsessionId%5D/recap.tsx
[recap-generator]: ../src/services/recaps/generate.ts
[recap-runtime]: ../src/features/conversations/recap-runtime.ts
[recap-tests]: ../tests/integration/recaps.test.ts
[reminder-tests]: ../tests/integration/revisit-reminders.test.ts
[reminders]: ../src/services/reminders/scheduler.ts
[reset]: ../src/services/storage/reset.ts
[review]: ../src/features/agents/brief-review.tsx
[reviewed]: ../src/domain/reviewed-draft.ts
[revisit]: ../src/domain/revisit.ts
[revisit-screen]: ../src/app/agents/%5BagentId%5D/reminder.tsx
[revision]: ../src/domain/agent-edit.ts
[root]: ../src/app/_layout.tsx
[runtime]: ../src/features/conversations/practice-runtime.ts
[saved-connection]: ../src/services/inference/saved-connection.ts
[session-cards]: ../src/features/conversations/session-list.tsx
[settings]: ../src/app/%28tabs%29/settings.tsx
[setup]: ../src/app/agents/%5BagentId%5D/setup.tsx
[sim]: development.md#verification-evidence
[storage-tests]: ../tests/integration/local-library.test.ts
[store]: ../src/preview/model.ts
[store-tests]: ../tests/domain/preview.test.ts
[support]: troubleshooting.md
[voice]: ../modules/repartee-voice/ios/ReparteeVoiceModule.swift
[voice-readiness]: ../src/services/voice/readiness.ts
