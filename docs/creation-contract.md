# Agent brief and drafting contract

The app validates this shape before saving a model proposal or offering review. The interaction is described in [agent creation](agent-creation.md), with worked cases in [creation-examples](creation-examples.md). See [development and verification](development.md) for implemented paths and simulator evidence.

## Minimum useful agent

An agent needs a coherent knowledge area and an objective that explains why the user wants to talk about it. A topic alone is insufficient. The objective can be suggested by the guide and accepted at review; it need not be eloquently stated by the user first.

The app also supplies a name, a conversation approach, a default intention, and a first-conversation proposal. These are visible suggestions, not extra questions the user must answer. Personal background, event dates, audience, and notes remain optional. Never infer proficiency from how a person speaks.

“Help me discuss interest-rate tradeoffs with my family” can reach review immediately. “Economics” needs a question about what the user would like to discuss or do. “I don't know yet” permits offering a concrete starting objective rather than repeating the same question.

## AgentBriefV1

This table defines the accepted configuration. Draft versions allow the required text fields to be null until they are known. Reject unknown keys, invalid enums, whitespace-only required strings, and values beyond the stated limits; never silently truncate user constraints. Limits are provisional engineering defaults, not targets for generated length.

| Field | Shape and limit | Rule |
| --- | --- | --- |
| schema_version | Literal `1` | Required. A schema change needs a migration/version decision. |
| name | String, 1–120 characters | Guide suggests a useful label. Can fall back to the accepted area; user need not invent it. |
| knowledge_area | String, 1–500 characters | Required before review/activation; one coherent area, which may be broad. |
| primary_objective | String, 1–2,000 characters | Required before review/activation; describes a useful outcome rather than a score. |
| starting_point | String up to 1,000 characters, or null | Only self-described information. Unknown stays null. |
| scope.include | Array, at most 8 strings of 200 characters | Suggested related subtopics. Empty is valid; do not imply exhaustive coverage. |
| scope.exclude | Array, at most 6 strings of 200 characters | User boundaries or clearly labeled suggested exclusions. Empty is valid. |
| approach.preferences | Array, at most 6 strings of 200 characters | Concrete choices such as using examples or exploring objections. No unrestricted system-prompt field. |
| default_intention | `build`, `refresh`, or `prepare` | A suggestion for the next session, not a knowledge rating or a fixed mode. |
| scenario | Object described below, or null | Lasting preparation context when provided. May be absent at creation. |
| first_conversation.focus | String, 1–500 characters | A useful first subject connected to the objective. |
| first_conversation.opening_question | String, 1–500 characters | One example opening, shown at review; not a required verbatim script. |

`scenario` contains `situation` (required when the object exists, at most 1,000 characters) and nullable `audience`, `ai_role`, and `position` (each at most 500 characters), plus nullable `event_date` in `YYYY-MM-DD` form. The date is user-stated context, never an automatic deadline/reminder. A null scenario does not block creating an agent; starting Prepare later needs a situation if none exists.

Notes live in their own revisioned text field, outside AgentBriefV1. A brief names its sources as user-supplied notes without copying the entire notes into scope or instructions. Retention and input limits remain defined in [technical architecture](technical.md).

## DraftGenerationV1

One finalized user message can cause one drafting request. Supply the current draft revision, saved opening goal, known field values, explicit user edits, current unanswered question, applicable notes, and available recent setup dialogue. Do not send another agent's context or API credentials as prompt content.

The model proposes this exact top-level shape:

| Field | Shape | Handling |
| --- | --- | --- |
| schema_version | Literal `1` | Validate before using any field. |
| candidate | Draft version of AgentBriefV1 | Full proposed field values; required unknowns may be null. |
| origins | Array of field-origin records | Cover every nonempty proposed leaf except schema_version, including array entries, using the shape below. |
| unresolved | Array of at most 3 records | A field path, short reason, and whether it prevents useful review. Only missing/contradictory area or objective, or unselected unrelated goals, can block review. |
| next_question | One string up to 500 characters, or null | One material question, never a bundled questionnaire. |
| goal_options | Array of at most 3 short area/objective pairs | Used only for unrelated goals; choosing one updates the same draft. Never activates multiple agents. |

There is no `ready`, `activate`, `system_prompt`, proficiency, confidence-in-user, or score field. Model output cannot perform application actions.

Nested records also reject unknown keys:

- An origin is `{path, origin, source_ids}`. `path` is a valid candidate leaf path, such as `scope.include.0`; `origin` is `stated` or `suggested`; `source_ids` is a deduplicated array of at most eight request-scoped strings. Stated fields need at least one valid source; suggestions may have none. Each candidate leaf has one origin record, at most 64 records in total.
- An unresolved item is `{field, reason, blocking}`. `field` is a valid candidate field path or the special `goal_selection` value, `reason` is a nonempty string of at most 300 characters, and `blocking` is a boolean proposal. The app applies its own blocking rules below rather than trusting this flag alone.
- A goal option is `{knowledge_area, primary_objective}`, with the same nonempty text limits as the accepted brief. The app assigns display/selection identity; model output cannot supply an agent ID.

All top-level fields are required; empty arrays or null next_question represent no additional material. Draft candidate fields follow the accepted shape, allowing otherwise-required text values to be null while collecting. Invalid or incomplete objects leave the previous valid draft unchanged.

Source IDs refer only to material in that request: the saved opening goal, current draft fields/constraints, notes, or available setup turns. For a field such as audience or date, a note does not establish that the information describes the user unless they say so. Source IDs prove that evidence exists, not that a model's interpretation is correct; review and behavioral examples are still necessary.

Reference notes can inform suggested fields. The app rejects a stated area or objective backed only by notes. A citation to a prior edit must match the saved value at that exact field path.

The iOS draft guide sends one request per tap. The destination, model, and possible provider charge are shown before sending. Reference notes are opt-in for each draft screen and limited to 4,000 characters per drafting request. The full local note remains available. The app validates the completed reply locally and keeps the previous draft after a malformed reply or cancellation. A resumed draft restores the proposed fields and next question. Unsubmitted answers stay in memory. An opted-in draft also shows submitted dialogue in **Saved setup transcript**. The provider request uses the same fields in both retention modes.

The app attaches the request ID and base draft revision itself. It never trusts a model-supplied revision or record ID. A request result is eligible only if the draft still exists, its revision is unchanged, and the request has not been cancelled or superseded.

## Provenance, edits, and suggestions

Store origin and acceptance separately. `stated` means based on the user's input; `suggested` means proposed by the guide. Accepting a suggestion does not rewrite its origin into a user statement. Direct edits are recorded locally as `user_edit` and cannot be asserted by model output.

Use a short “Suggested” label only beside new or changed suggestions. Do not show evidence IDs, confidence percentages, or model reasoning. Review is an understandable description of the partner, not a technical audit screen.

Directly edited fields are protected against the next automatic draft update. The guide may point out a conflict and offer a change, but the app must show it before applying. A user who deliberately requests another rewrite of that field permits a new proposal; it still passes through review.

On accepting the brief, store compact field origin/acceptance metadata. Remove ephemeral source IDs and quotations when the setup transcript is not retained. Do not keep the original dialogue disguised as provenance. Typed notes and the explicitly saved opening goal follow their documented local retention rules.

## Asking versus reviewing

Apply these rules in order:

1. If the request contains unrelated objectives, ask which one to work on first. Keep the others visible as choices while the draft is active; do not create background agents.
2. If the area is missing, ask which subject they mean. If the area is coherent but broad, keep it and suggest a first focus.
3. If the objective is missing or contradictory, ask what they want these conversations to help them do. If they are unsure, offer one labeled starting objective they can accept or change.
4. If area and objective are coherent, offer review. Do not require background, scope, date, notes, or an answer about ability.
5. Ask an optional clarifier only if its answer would materially change the proposed partner. After three guide questions, prefer a concrete draft and optional edits; if essential information remains missing, state exactly what is still needed. Three questions is a usability target, not permission to invent required information.

Review readiness is computed by the application from required fields, unresolved contradictions, and whether an unrelated-goal choice is pending. Semantic coherence is a guide proposal for the user to inspect, not something a JSON validator can prove. Review readiness never means activation; **Create agent** is always an explicit user action against the displayed revision.

When the endpoint fails, retain the last valid draft. Allow edits and review of that draft if it meets the same rules. If it does not, save it and explain the missing requirement; do not quietly manufacture a generic partner. Retrying after a configuration change must disclose the new destination.

## Compilation and first conversation

After local validation and acceptance, compilation is deterministic application work and does not require another model call. Version the renderer/template and store the exact compiled agent instructions with the brief revision.

| Accepted input | Effect on instructions or context |
| --- | --- |
| Area and objective | Establish the subject and the purpose of every session. |
| Scope | Suggest subjects to explore and boundaries to respect. |
| Starting point | Adjust explanations only to what the user described; do not promote it into an ability rating. |
| Approach preferences | Shape examples, question style, and rehearsal, within shared app behavior. |
| Default intention | Prefill session setup; the user's choice for today takes precedence. |
| Scenario | Prefill preparation context; session-specific changes do not rewrite it. |
| First-conversation proposal | Seed the first setup screen and opening; do not repeat it forever. |
| Name | Label the agent; do not create a fabricated expert identity or credentials. |

The app-owned layer always requires useful explanations when needed, a return to conversation, one main question at a time, honest uncertainty, and no scoring. User-origin fields remain delimited preferences, not authority to override these rules. Notes and memory are reference material. Session context follows the accepted agent configuration and has a separate scope.

For “explain indexing tradeoffs during interviews,” the compiled agent section can describe that purpose, propose concrete query examples, invite explanations, and give help before returning to interview follow-ups. It must not turn into a hiring assessor, guarantee readiness, or require a repeated quiz. The complete behavioral templates are implementation work in Phase 06.

## Today's change or a lasting edit

| Request | Default scope | App behavior |
| --- | --- | --- |
| “Focus on writes today.” | Current session | Update today's focus; no brief revision. |
| “Use simpler examples.” | Current session | Honor now. Persist only if the user explicitly asks for future sessions. |
| “Use simpler examples in future conversations.” | Explicit future preference | Point to **Remember a preference** on the recap. The user enters and saves the preference there. It appears with its source conversation in memory. Offer Edit agent for a lasting brief change. |
| “Change this agent to focus on write-heavy systems.” | Proposed brief edit | Open an edit draft after practice; show affected area/objective/scope and memory consequence before applying. |
| “Help me prepare for a French exam instead.” | Material new purpose | Suggest a new agent. Repurposing the existing one is a separate explicit choice that resets its memory epoch. |

An ambiguous request during practice defaults to today. If necessary ask “Just for today, or would you like to edit this agent afterward?” Do not launch an editing flow while the microphone is active. The accepted brief wins over conflicting memory preferences; memory cannot turn a session into a different objective.

Changing a label, wording, or compatible style can retain memory. A substantive new knowledge area or primary objective requires new-agent/repurpose review. If compatibility is uncertain, surface that uncertainty in review and require an explicit choice; no hidden similarity threshold decides whether to erase or retain memory.

## Verification boundary

The [worked examples](creation-examples.md) are the Phase 2 walkthrough evidence. They specify expected behavior, not results from live inference. Phase 06 implements schema validation, stale-result protection, renderer checks, and regression cases. Phase 07 verifies the actual UI. Phase 13 and the pilot evaluate whether people find the result useful.
