# Screens and user flows

> Superseded for screens and navigation by the [11 November redesign](redesign.md).
> The earlier specification below is retained as historical context.

The implemented preview follows the [supplied visual exports](../design/), including their pale blue surfaces, Newsreader display type, and Inter interface text. This document describes the intended workflows and accessibility behavior. See [UI implementation](components.md) for the screen-by-screen mapping and current preview boundaries.


Phase 2 interaction specification, 8 November 2026. The layouts and visual defaults below are proposed foundations, not implemented screens or results of user testing. The [creation examples](creation-examples.md) provide the desk walkthrough and the [creation contract](creation-contract.md) defines field/review rules. High-fidelity layouts and physical-device validation remain implementation work.

## Navigation

Use **Agents**, **History**, and **Settings** as primary destinations. Agents is the entry screen, showing saved agents, unfinished creation drafts, and agents due for a revisit. Creation, session setup, live conversation, and recap are focused screens outside the tab bar.

```mermaid
flowchart TD
    Agents[Agents] --> Creation[Describe your goal]
    Creation --> Clarify[Clarify and draft]
    Clarify --> Review[Review agent brief]
    Review -->|Refine| Clarify
    Review -->|Create agent| Detail[Agent detail]
    Agents --> Detail
    Detail --> Setup[Conversation setup]
    Setup --> Session[Conversation]
    Session --> Recap[Recap]
    Recap --> Detail
    History[History] --> Recap
    Reminder[Reminder] --> Detail
    Settings[Settings] --> Data[AI connection and local data]
```

## First use and agent creation

Introduce what the app helps with briefly; no Repartee sign-in is required. Users can enter and save a goal immediately. Before AI refinement, offer provider setup and explain where text goes and that inference uses their API key. “Create an agent” opens with “What would you like to understand, keep fresh, or prepare to talk about?”

Let the user speak or type their intention. Do not start with a name, mode picker, or configuration form. The setup guide asks one focused follow-up at a time and reveals an editable draft as the purpose becomes clear. An already specific request can go directly to review.

The review shows the suggested name, knowledge area, objective, approach, scope, optional notes/scenario, and proposed first conversation. Identify suggestions where the user did not specify a value. Entering review stops setup audio; voice refinement requires an explicit action to resume. Offer **Create agent**, **Refine**, and **Save draft**. Creation never automatically opens the microphone for a practice session.

After creation, offer **Start first conversation** with the suggested focus and intention filled in, and **Return to agents**. The full interaction and worked example are in [agent creation](agent-creation.md).

Before first microphone use, including spoken setup, explain local recognition, selected-provider text processing, and saved-data choices. Full transcript saving defaults off; briefs, recaps, and memory still persist locally. Request permission when the user chooses to speak. Denial leaves typed creation, agent editing, and history accessible. Practice still requires speech input in the MVP.

## Creation screen layouts

Use one column on the phone with a scrollable content area and primary actions above the keyboard/safe area. Keep a question and the draft in the same flow; do not squeeze a desktop-style split view onto a phone. Expandable detail avoids showing the whole brief as a required form.

### A. Goal entry

```text
‹ Agents                            Save draft

What would you like to understand,
keep fresh, or prepare to talk about?

[ Speak your goal ]
or type
[ Goal text / editable recognized text      ]

+ Add notes                         optional

Agents and recaps stay on this phone.
Full transcript saving: Off          Change

[ Continue ]
```

Continue is enabled when the goal has non-whitespace text. Speaking starts only on the Speak action. For setup, stop recognition to review/edit the text, then Continue or Send submits it for refinement. With permission denied or recognition unavailable, focus the typed input without losing the goal. Opening notes stops capture; pasting notes does not submit a model request.

The first goal and notes can be saved locally before an AI connection exists. Continue then opens connection setup if needed. No agent name, intention, background survey, or avatar selection is required here.

### B. Single AI connection, only when needed

```text
‹ Your goal

Connect AI
Your text goes to the endpoint shown below.
Usage is charged to your API account.

API key      [ •••••••••••••••• ]     Show
Model        [ model ID         ]
Advanced     ▸ Base URL: https://api.openai.com/v1

Test uses a small synthetic request; no goal or notes.
[ Test connection ]
Connection works.                    (after success)
[ Continue with this connection ]
```

Testing and sending the goal are separate actions. A successful test unlocks Continue; it does not send saved personal content itself. Save non-secret settings and the key securely; never expose the key in success/error text. Model is entered manually; no provider catalog, OAuth buttons, or model discovery. The advanced URL is optional to edit. Masking affects display, not encryption claims.

Back returns to the saved goal. Key/model/network failures stay on this screen with a field-level error or Retry. Later connection edits are in Settings; apply after ending or explicitly cancelling active setup/practice and generation. Keep the saved draft/records and stop audio before changing the connection. Changing the host clears the old key. A changed destination is shown before retrying old work.

### C. Clarification and evolving draft

```text
‹ Agents                            Save draft

What would you like these history
conversations to help you discuss?

[ Speak ]   [ Type your answer…        Send ]

Your agent so far                          ▾
Area: History
Purpose: Still to clarify

+ Add or edit notes
[ Review agent ]                   when eligible
```

Show the latest question prominently and earlier available setup exchanges behind an expandable view. One question at a time. A small draft card updates from validated final results, never from partial speech/JSON. Suggested fields carry a subtle text label. During generation, show “Updating your draft…” and keep saved fields readable; no fake completion percentage.

With unrelated goals, the same question area shows at most three choice buttons; selecting one refines the draft without activation. Review becomes available when the local rules in [creation contract](creation-contract.md) allow it. If the model suggests another optional question after the required information exists, Review remains available.

The main forward action becomes Review when a useful draft exists. Users can still answer or edit; they are not forced to complete a fixed question count.

### D. Review the proposed partner

```text
‹ Refine                            Save draft

Index tradeoffs                     Edit name

Your purpose
Explain index tradeoffs to my backend team.

How we'll talk
Use concrete query examples, with explanations
and follow-up questions when useful.

First conversation                  Suggested
Explain a query and explore an index tradeoff.
Example: “What query would you like to explain?”

Details                               ▸
  Area, scope, background, default intention,
  preparation situation, and notes

[ Create agent ]
  Refine by speaking or typing
```

Purpose, approach, and first focus lead; optional fields stay under Details. Do not require individual acceptance toggles for every suggested field. Create agent accepts the exact visible revision as a whole. Missing area/objective or unresolved unrelated-goal choice prevents activation and has a specific correction action. A model saying “ready” never enables activation by itself.

Entering review stops capture and waits for finalized text. If it is still updating, disable Create and say why. If the user edits, return to a new review revision. On Create, keep the button busy until the atomic local save returns; repeated taps are harmless. On save failure, preserve the in-memory review with Retry and an honest unsaved status.

### E. Correct or refine

An Edit action opens one field, with Save changes and Cancel. Saving protects the field from silent model replacement. Refine by conversation uses the same clarification screen and then shows the changed review. When a result conflicts with a protected edit, show the proposed change separately; do not replace the edited field under the user's cursor.

A speech correction updates the setup input and invalidates any dependent pending result. Do not require correcting an entire conversation to fix a single area/objective. Optional blank fields remain blank rather than provoking another question.

### F. Save, leave, and return to a draft

Autosave the opening goal and validated structured changes locally; display “Saved on this phone” only after the write succeeds. Save draft exits to Agents. Back/close normally keeps the saved draft and stops audio/inference; discard is a separate explicit action with a confirmation describing the draft-only loss.

Draft cards show the proposed name or “Unfinished agent,” a short goal excerpt, and last saved time. Resume opens the current brief and unanswered question. With transcripts off, show “Your draft was saved; the full setup conversation was not.” Do not reconstruct old chat bubbles from the brief. Notes and fields can still be edited offline.

### G. Creation success and later editing

Successful activation opens Agent detail with a brief “Agent created” confirmation, the accepted purpose, and **Start first conversation**. Avoid another mandatory success screen. Creation does not start recording or enable reminders. If the app restarts after saving but before navigation, the same agent is already visible in Agents.

Edit agent uses the creation screens with **Review changes** and **Apply changes**. Show before/after values for changed purpose, area, scope, and approach. Keep current history visible. If practice is active, save the edit draft and explain that applying waits until practice ends.

Material repurposing shows **Create a new agent** first and **Repurpose this agent** as a separate action. Explain that repurposing keeps history but starts fresh memory. If compatibility is uncertain, ask the user to choose how to proceed after showing the change; do not silently reset or merge memory.

## Agents

Show “Create an agent,” unfinished drafts, agents due for a revisit, and other active agents ordered by recent activity. Cards show name, a short objective, last conversation date, and next revisit date if configured. Name alone is insufficient to distinguish two agents in the same area.

Empty-state starters are intentions such as “Understand inflation for everyday conversations,” “Keep database fundamentals fresh,” or “Prepare to debate remote work.” Choosing one fills the opening request and enters creation; it does not activate an unseen generic configuration.

An archived filter provides access to archived agents. Avoid mastery bars, streak pressure, and “weak agent” labels.

Browsing Agents or Agent detail never triggers inference. Show the latest ready recap's next-conversation suggestion when eligible for the current memory epoch; otherwise use the brief's first focus as a neutral starting suggestion. After prior sessions, label the fallback “From your agent's purpose,” not “Recommended from last time.” Do not infer a reminder cadence or skill level from browsing behavior.

## Agent detail and editing

Agent detail contains:

- Name, knowledge area, objective, and the agreed approach.
- **Start a conversation**, with a suggested focus and intention.
- Brief, scope, notes, and optional scenario.
- Recent recap, next-conversation suggestion, and previous sessions.
- Inspectable agent memory, reset control, reminder settings, archive, and delete.
- **Edit agent**, using conversation or direct brief-field edits.

Editing creates a proposed revision and shows the change before applying it. An active conversation keeps its original configuration; publishing a revised brief waits until that conversation ends. Material changes to the area or objective suggest a new agent, or an explicit repurpose action that resets memory while retaining visible history.

Changing today's focus or intention does not edit the saved brief. User-facing screens talk about purpose and approach; prompt templates and version hashes remain implementation details.

Resetting memory excludes older sessions from future continuity while retaining visible history. Show that distinction before reset. If an active connection uses the affected memory, explain that resetting will end it.

## Conversation setup

The default path should be quick: start with the agent's suggested intention, a target duration, and a useful next focus. Show the selected provider/model and whether a full transcript will be saved. The choice is fixed for that interaction; setting changes apply to future ones. Build, Refresh, and Prepare remain available, without requiring the user to reconsider the agent's purpose each time.

For Prepare, reuse the agent's scenario if present. Ask for a situation only when neither the agent nor the current request provides one. Audience, role, position, and event date are optional refinements.

| Intention | Example description |
| --- | --- |
| Build | “Explore the ideas together, with explanations when useful.” |
| Refresh | “Bring familiar ideas back to mind and revisit earlier discussion.” |
| Prepare | “Practise this situation with relevant questions and follow-ups.” |

Prepare maintains the role while useful. When the user is unfamiliar or requests help, briefly explain and then return to rehearsal.

The setup screen is the last step before audio: suggested focus, intention, duration, the single connection/model, and transcript saving. **Start conversation** explicitly prepares speech and requests the opening. **Change focus** affects today. **Edit agent** leaves setup for a separate edit draft. For a returning user, the normal path is Agent detail → setup → Start; no repeated goal-discovery dialogue.

The session intention defaults to the accepted brief's intention, with all three choices visible. A recap can suggest a focus, but it cannot silently replace a saved preparation situation. Only Prepare requires an additional situation when none exists. No reminder, event date, or notes are required to start.

## Conversation screen

Keep the agent name, current focus, intention, active elapsed time, and audio state visible. Use explicit turn controls initially; do not imply the microphone remains listening while native TTS plays. Show the latest exchange with an expandable transcript. Mute, pause/resume, interrupt/talk, and end remain accessible without scrolling.

Microphone status uses text as well as a visual indicator. Transcript fragments are provisional until finalized. Mark interrupted AI speech; generated text that never played must not be presented as fully heard.

The native practice screen places live captions beside the audio status. **Stop reply** stays with the fixed practice controls. The fixed button labels scale up to twice their default size to leave room for the captions, which continue to use the system text size.

| State | What the user sees | Available action |
| --- | --- | --- |
| Connecting | “Connecting your conversation…”; microphone off | Cancel or retry. |
| Listening | “Your turn”; microphone state visible | Speak, mute, pause, or end. |
| Responding | “Preparing a response…” | Pause or end. |
| Speaking | AI playback and corresponding text | Interrupt/talk, mute microphone, pause, or end. |
| Muted | “Microphone muted” | Unmute; existing playback may finish. |
| Paused | “Conversation paused”; all audio stopped | Explicit resume or end. |
| Connection lost | Connection failure and saved/unsaved status | Reconnect or finish with a partial recap. |
| Finishing | Audio off; local save/recap status | Return to agents while processing continues in the foreground; explain source-loss limits. |

Returning from another app leaves audio paused. Never resume microphone capture merely because the app becomes active. At the target time the agent offers to wrap up; users can finish earlier or continue within the disclosed hard limit. Pauses do not count as active time.

## Recap and history

Use **What we covered**, **Useful takeaways**, **Questions to revisit**, and **A possible next conversation** where supported. Connect the suggestion to the agent's objective without asserting goal completion. Expression suggestions refer to specific exchanges.

The primary action is **Return to agent**. Secondary actions are another conversation, reminder settings, and viewing a saved transcript when one exists. Failed recaps offer retry only while their source is available. Otherwise explain that the transcript was not retained and the recap cannot be regenerated. Interrupted or incomplete coverage is labeled partial.

History filters by agent and intention. Creation dialogue is not listed as practice history. An agent's previous sessions remain distinguishable after a brief revision; history may show the purpose used at that time when it differs.

## Settings, permissions, and accessibility

Settings includes one AI connection, transcript-saving default, permissions, data explanation, and deletion/reset. Connection setup has a masked API key, model ID, and an OpenAI base URL editable under Advanced. A synthetic test can use quota; show its destination and errors. Do not add provider pickers, account login, or a saved-connection list. Request notification permission only when reminders are enabled.

Draft, transcript-only, session, agent, and full local reset flows describe affected data before confirmation. Provider disconnect is separate and preserves agents. Pending deletion prevents content from entering model context. Explain the absence of cloud recovery and the distinction between local deletion and provider retention.

Support system text sizing, screen readers, sufficient contrast, generous targets, and reduced motion. Recording state must not rely on color or animation alone. Keep transcripts available during playback.

Offline, saved agents, notes, recaps, memory, and opted-in transcripts remain readable; local edits and reviewed-brief compilation can be saved without inference. AI refinement and practice require the chosen endpoint to be reachable. Creation resumes from saved draft fields; practice shows saved metadata and available text, without promising recovery of unsaved speech. If another voice interaction is active, return to or end it before opening another.

## Visual and component foundations

These are working design tokens for the first implementation, subject to accessibility/device checks. Use native system typography and familiar controls; the conversation and the user's objective carry the identity. Avoid character portraits, experience points, progress rings, and decorative microphone animations that could imply an assessment.

| Token | Light appearance | Dark appearance |
| --- | --- | --- |
| Canvas | `#F7F6F2` | `#121917` |
| Surface | `#FFFFFF` | `#1C2722` |
| Primary text | `#1F2933` | `#F2F5F3` |
| Secondary text | `#52606D` | `#B5C2BA` |
| Primary action fill | `#255D4B` | `#99D1BA` |
| Primary action text | `#FFFFFF` | `#14241D` |
| Error text | `#9C2F2F` | `#F2A8A5` |

Use system title/body/caption text styles with Dynamic Type; no fixed-height text containers. Spacing uses 4/8/12/16/24/32 logical units, a 20-unit screen gutter, and 16-unit card padding. Controls have at least a 48-unit touch area. Cards use a 12-unit corner radius and restrained borders; shadows are optional decoration, never the only grouping cue. Preserve readable width at large text sizes by stacking actions instead of truncating them.

| Component | Required states and behavior |
| --- | --- |
| Primary/secondary action | Default, pressed, disabled, busy; label explains the next action; no duplicate submission. |
| Text/notes field | Label, optional helper, focus, invalid, saved/unsaved; errors announced near the field. |
| Brief card | Loading, valid, changed, suggested field, missing required field; no numeric readiness indicator. |
| Agent/draft card | Purpose excerpt and date; distinguish draft, active, due, and archived in text. |
| Speech control | Idle, capturing, finalizing, unavailable, muted, paused; capture state uses words as well as color. |
| Notice | Permission explanation, connection failure, local-save failure, source lost; each offers a specific action. |
| Review diff | Before/after field labels plus memory consequence; screen readers can traverse in a logical order. |

Keep focus on the user's input when draft content updates. Announce a brief update politely instead of reading the entire card after every change. Move accessibility focus to the review heading on deliberate navigation. Buttons need descriptive spoken labels; keyboard focus order follows the visual order. Notes/keyboard/bottom sheets must not obscure the primary action or an active microphone indicator.

Text contrast for the listed text colors on their canvas/surface and action pairs was calculated in this documentation phase: minimum 5.97:1 in light appearance and 8.01:1 in dark appearance; touch, scaling, VoiceOver, audio-state clarity, and reduced-motion behavior still require implementation and device tests. High-fidelity styling should preserve the same screen priorities rather than adding new setup requirements.
