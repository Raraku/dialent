# Features and MVP requirements

This is the working MVP scope after Phase 1. It preserves the three goals, persistent agents, optional notes, guidance, and no scoring while selecting local storage and user-supplied inference. Open-source development and optional full transcripts are confirmed. See [decisions](decisions.md) for remaining validation gates.

## 1. Conversational agent creation

Users begin by speaking or typing what they want to understand, keep fresh, or prepare for. The setup guide clarifies the area and objective, proposes a brief, and lets the user refine it before creating the agent. Optional pasted notes can shape its context. See [agent creation](agent-creation.md).

Acceptance criteria:

- Start with the goal, not a required agent name, mode selection, or prompt editor.
- Ask focused follow-ups only when they change the agent's scope or approach. A clear opening request can go directly to review with zero questions. A user unsure of their objective can accept a labeled proposal; optional background/date fields never block creation.
- An agent needs one coherent primary knowledge area and related objective. Related subtopics are allowed; unrelated goals trigger a suggestion to create separate agents.
- The draft shows the purpose, approach, suggested focus, and which details were proposed rather than stated by the user.
- Voice transcription can be corrected; typing supports setup when speaking is inconvenient or permission is denied.
- Create agent compiles the exact reviewed brief into versioned instructions locally without another model call. Generation alone cannot activate an agent. Schema, provenance, and protected-edit behavior follow [creation contract](creation-contract.md).
- Structured drafts can be resumed or deleted on-device. Failure preserves the latest saved fields; unsaved dialogue cannot be recovered after process loss. Repeated activation cannot create duplicates.
- Creation dialogue does not count as practice, create a practice recap, or reset revisit cadence.
- Raw prompt editing, shared agents, and autonomous external actions are deferred.

## 2. Saved agents

An agent is the reusable partner for a knowledge area and objective. It has a brief, optional notes, generated configuration, its own sessions, and bounded memory. A topic describes its subject; the MVP has no separate top-level topic container.

Acceptance criteria:

- Users can edit, archive, restore, or delete an agent and inspect its current brief.
- Multiple conversations with different intentions and scenarios can serve the same agent objective.
- Two agents may cover the same knowledge area with different goals; their notes and memories stay separate.
- Brief edits produce a reviewed revision. Notes edits also preserve versioned context; each session uses fixed brief and notes revisions.
- Permanent changes are applied after any active session ends. A session-specific request does not silently rewrite the brief.
- A materially different purpose suggests a new agent; explicitly repurposing an existing agent resets memory while preserving visible history.
- Archiving hides the agent from the active list and disables its reminder while retaining history. Restoring does not silently re-enable notifications.
- Deletion removes the agent's revisions, sessions, notes, recaps, derived memory, reminders, and related drafts through the flow in [technical architecture](technical.md).

## 3. Session setup

Use the agent's suggested **Build**, **Refresh**, or **Prepare** intention, a target length, and an optional focus. Users can change the intention without changing the agent's objective. Proposed time choices are 5, 10, or 15 minutes, with 10 minutes selected initially. These are pacing preferences, not tests.

For Prepare, reuse the agent's scenario or describe the situation in one sentence, for example “Help me defend remote work in a team debate.” Optional fields refine the audience, AI role, position to defend, and event date. The event date is context only; it does not create a calendar entry or deadline notification.

Acceptance criteria:

- Setup explains each intention in plain language.
- A reviewed active agent is required. Build and Refresh need no additional required fields; Prepare needs a situation brief only if none is already saved on the agent.
- Users can choose Refresh for their first session when they are already familiar with the agent's knowledge area.
- Starting requires a usable selected inference connection, microphone/speech permission, and supported on-device recognition. Show the destination and transcript-saving choice before starting; no Repartee sign-in is required.
- Session duration and operating limits are communicated before starting; limits are defined centrally in [technical architecture](technical.md).

## 4. Spoken conversation

The AI opens the discussion and responds to the user's actual contributions. Build can explain a new idea; Refresh invites recall before supplying a reminder; Prepare adopts the agreed conversational role. In all three, the AI explains and guides when the user is unfamiliar, then returns to the discussion or rehearsal. See [conversation design](conversation-design.md).

Controls are pause/resume, mute/unmute, interrupt the AI, and end. A transcript supports reading along. Users can verbally request a simpler explanation, an example, a different angle, or a return to the original subject.

Acceptance criteria:

- The AI asks one main question at a time and follows up on the answer instead of reading a fixed questionnaire.
- The user can stop AI playback and take a turn. Explicit turn controls and stop/talk are the baseline. Automatic turn detection/interruption is an optional feasibility target.
- Pause stops local recognition, playback, and response generation. Mute stops microphone capture while permitting the current AI response to finish. In the baseline, inference receives finalized text rather than microphone audio.
- The UI distinguishes listening, responding, muted, paused, and connection failure. It never displays “listening” when capture is unavailable.
- Ending stops local audio immediately; a failed save cannot leave the microphone running.
- An active iOS conversation continues when the device locks or the app moves to the background. The AI gives spoken explanations that work without looking at the screen.
- Leaving the conversation screen within Repartee or receiving a system audio interruption pauses the session. Resuming requires an explicit user action.
- A denied permission, unavailable service, or lost connection has a recovery path without losing saved records. Unsaved speech/transcripts may be lost on process termination and must be labeled honestly.

## 5. Recaps and history

After a conversation, show what was covered, useful explanations or distinctions, unresolved questions, and one possible next conversation. A recap may suggest a clearer way to express a particular idea, validated against the relevant exchange; navigation to that exchange requires a retained transcript. It must not infer an overall ability level.

Acceptance criteria:

- Recaps distinguish the user's words from the AI's explanations and do not invent events or quotations.
- A session with no finalized user speech has no substantive recap and does not count as a completed revisit.
- If source coverage is incomplete, the recap explicitly covers only the available portion. Saving a recap does not imply saving its full transcript.
- A recap can be pending or unavailable independently of session completion. It can finish while another screen is open in the foreground. With transcripts off, retry requires the in-memory source still to exist; after process/source loss it cannot be regenerated. With transcripts on, retained turns support later retry.
- History shows agent, intention, date, active duration, completion/interruption status, recap availability, and a transcript only if saved. Never show broken source links for an ephemeral-source recap.
- Users can delete an individual session, excluding it from future memory/suggestions. Deleting only its transcript preserves a labeled recap while removing transcript links and quoted source evidence.
- No recap or history screen contains scores, inferred mastery, or a pass/fail judgment.

## 6. Returning to an agent

Agent detail shows the last conversation and a suggested angle for the next one. Users can start again directly, with the accepted default intention and a focus from eligible recent context; both can be changed for today. Refresh is useful for a revisit; other intentions remain available. Browsing agents uses saved suggestions and never calls the model; absent usable recaps, fall back to the accepted brief without claiming a remembered exchange.

Proposed reminders are optional and simple: one schedule per agent, a user-chosen cadence, and a local time. Seven days is an initial convenience default, not a claim about optimal memory retention. Users can change the interval, snooze, or disable it.

Acceptance criteria:

- A completed session with finalized user speech moves that agent's next revisit date forward by its chosen interval, regardless of intention.
- Interrupted sessions and failed connection attempts do not reset the interval.
- Due agents remain visible inside the app when notification permission is denied.
- Notifications are requested only when reminders are enabled. Notification text is generic by default so an agent's name or objective is not exposed on the lock screen.
- Tapping a reminder opens agent detail, never an automatically recording session.
- Archiving, deleting, resetting local data, or disabling a reminder cancels the corresponding device notification.
- Reminder timing follows the chosen interval, not a score, a diagnosed weakness, or an inferred forgetting curve.

The MVP schedules one device-local notification for the next revisit. If ignored, the agent stays due in-app without repeated notifications; a completed conversation or explicit snooze schedules the next one. Cross-device scheduling and server push are deferred; time-zone behavior is specified in [data model](data-model.md).

## 7. AI connection and local data controls

Use the app without a Repartee account. Saved agents, notes, recaps, memory, revisions, drafts, and history metadata live on-device. Users configure one OpenAI-compatible endpoint, API key, and model. OpenAI is the default URL; an advanced URL field preserves BYOK compatibility. Other provider adapters, account sign-in, model discovery, and multiple saved connections are deferred. See [Phase 1 decisions and sources](phase-1-decisions.md).

Acceptance criteria:

- Before first inference/microphone use, explain the selected destination, local recognition, saved structured content, and optional raw-text retention. Default full transcript saving off for creation and practice; do not silently retain raw dialogue in another record.
- Users can delete drafts, transcripts, sessions, agents, or all local data. Deletion invalidates dependent memory and pending generation. A full reset also removes keys and notifications.
- Provider disconnect removes its local credentials and cancels affected requests while retaining agents. Changing the endpoint origin clears its key; never silently fall back to another endpoint.
- The app does not offer audio replay or persist raw recordings as a product feature in the MVP.
- Local diagnostics exclude keys and personal content; hosted analytics is deferred. Browsing/editing saved local records works offline, while model generation needs the selected endpoint to be reachable. No cloud recovery or cross-device sync is promised.
- Custom endpoints support a defined text contract, not assumed audio/schema parity. Use a manual model ID; invalid structured outputs cannot activate an agent.
- Provider charges/plan limits belong to the user. Report available usage without inventing a monetary cap or treating API-key access as consumer subscription access.
- Local deletion does not erase provider-side processing records; explain retention separately for the chosen service.

## Explicitly deferred

| Capability | Why it is deferred |
| --- | --- |
| Scores, grades, skill ratings, leaderboards | Explicitly outside the MVP direction. |
| Adaptive mastery tracking or spaced-repetition engine | Returning can work with a simple cadence and conversation context. |
| File uploads, URL ingestion, web search, retrieved citations | Requires a separate ingestion and grounding design; pasted notes are the confirmed starting point. |
| Full mock debate formats, presentation recording, pronunciation analysis | Prepare initially supports flexible conversational rehearsal. |
| Curricula, flashcards, quizzes, code execution | Separate interaction models beyond the core conversation. |
| Social features, human coaches, sharing, collaboration | Initial experience is private and individual. |
| Bundled offline models, audio replay, realtime cloud speech | The app uses native speech with user-selected text inference. |
| Hosted accounts, cloud storage/sync, inference credits, hosted analytics | Unnecessary for the initial low-cost local app. |
| Android release, multilingual support, billing | Revisit after validating the iOS English-language conversation loop. |
