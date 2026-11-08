# UI component implementation

Component work for the Phase 3 foundation, 8 November 2026. These components are integrated into the preview, which runs in the browser and on the iPhone simulator. It uses in-memory state, authored examples, and no recording or inference.

## Shared controls

| Component | Location | Behavior |
| --- | --- | --- |
| IconButton | `src/ui/controls.tsx` | Labeled 48-unit target, pressed/selected/disabled states, decorative icon excluded from its accessible name. |
| SectionHeader | `src/ui/controls.tsx` | Heading, optional detail, and optional text action. |
| ChoiceGroup | `src/ui/controls.tsx` | Controlled radio options, descriptions/icons or a compact row, explicit checked state for web/native accessibility. |
| Disclosure | `src/ui/controls.tsx` | Controlled local expansion state, visible title, and announced expanded state. |
| ToggleRow | `src/ui/controls.tsx` | Labeled controlled switch with optional explanatory copy. |
| EditorSheet | `src/ui/controls.tsx` | Reusable modal with scrollable body, close/cancel handling, safe area, keyboard avoidance, and separate action footer. |

Existing typography, fields, buttons, cards, notices, and loading/empty/error states remain in `src/ui/primitives.tsx`. Text has heading levels, buttons expose busy/disabled states, and notices accept text or composed content. Empty string conditions are coerced to booleans so they cannot become raw children of native views.

## Agent and conversation components

| Component | Location | Used in |
| --- | --- | --- |
| AgentCard | `src/features/agents/components.tsx` | Agents list with area/objective/intention and next focus. |
| AgentBriefCard | `src/features/agents/components.tsx` | Example review and agent detail, with purpose, approach, first conversation, and expandable details. |
| IntentionSelector | `src/features/agents/components.tsx` | Build, Refresh, and Prepare selection with plain-language descriptions. |
| SessionLengthPicker | `src/features/agents/components.tsx` | 5/10/15-minute radio choices. |
| AgentBriefEditor | `src/features/agents/brief-editor.tsx` | Name/area/purpose/approach/first-focus editing, local validation, before/after review, cancel, and explicit apply. |
| NotesEditor | `src/features/agents/brief-editor.tsx` | Bounded notes editing with save/cancel and error handling. |
| SessionCard | `src/features/conversations/components.tsx` | History and per-agent sessions, with metadata derived from the session rather than hard-coded labels. |
| ConversationStatus | `src/features/conversations/components.tsx` | Clear paused/muted/microphone-off preview state. |
| ConversationControls | `src/features/conversations/components.tsx` | Mute, explicit interrupt, pause/resume, and end callbacks. |
| TranscriptPanel | `src/features/conversations/components.tsx` | Expandable authored example, clearly distinguished from a recorded/saved transcript. |
| RecapSection | `src/features/conversations/components.tsx` | Reusable covered/takeaway/revisit/next-conversation sections; absent content is omitted. |

Choice, editor, and display components accept values/callbacks; they do not call inference, request permissions, or write production storage. The brief editor currently covers the listed fields; complete conversational drafting, provenance protection, all optional-field editors, and durable publication remain later workflow work.

## Preview interaction rules

The preview state model lives in `src/preview/model.ts`, with its React subscription wrapper in `src/preview/store.tsx`. It supports component evaluation without a backend or native device:

- Drafts retain their own goal and notes for the running preview; saving one draft does not overwrite another. Reopening uses an opaque draft ID rather than goal text in a URL.
- A brief edit changes nothing until the user sees the review and applies it. Cancelling the editor leaves the accepted preview agent untouched. Stale reviewed revisions are rejected.
- A changed area/objective defaults to a new preview agent. Explicit repurposing advances the memory epoch; earlier session records and accepted brief references remain. A new agent does not inherit the old agent's notes/history. Repurposing keeps notes, and review says to check them for the new purpose.
- A name/approach change preserves continuity. Existing sample sessions keep the brief revision/name associated with them rather than being relabeled as a new purpose.
- Reference notes cannot be changed while that agent has an active preview session. Brief publication is also blocked until that preview ends.
- The transcript default is off. A session captures its own choice at start; changing the default cannot retroactively change that choice. The preview records no speech in either mode.
- Pause/end affect preview state only. There is one active preview interaction, and reset clears edits/settings back to authored fixtures.

These rules demonstrate component interactions. They do not satisfy the planned SQLite transactions, durable revision history, deletion/retention guarantees, prompt compilation, or actual audio controller.

## Verification

`npm run check` passes with 25 domain/fixture/preview cases. The eight added preview cases cover separate draft notes, invalid writes, stale revisions, memory boundaries, new-agent isolation, active-interaction protection, transcript choice capture/override, and reset behavior.

Seven Playwright flows cover draft notes/resumption, session setup/conversation/recap, missing data, edit cancellation/review/apply, a new-purpose branch preserving the original agent, notes editing/cancel, and the transcript default/session override. Each flow also checks browser runtime/console errors. Source exports pass for both iOS/Hermes and web.

Mobile-width light/dark component layouts were visually reviewed, and the Agents screen was inspected on the iPhone 17 Pro simulator. Native keyboard, VoiceOver, audio, and physical-device operation still need their own checks. No dependencies or paid services were added for this component work.
