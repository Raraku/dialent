# Creating an agent from a goal

**Confirmed direction:** an agent primarily represents one area of knowledge with a related objective, and supports multiple conversations. The user starts by talking about their goal; Repartee helps flesh out the agent and generates its prompt. The flow below is the working specification. Phase 1 selects local storage and user-supplied inference; implementation is pending. Phase 2 now defines the [brief/drafting contract](creation-contract.md), [worked examples and walkthrough](creation-examples.md), and [screen layouts](design.md).

## What an agent represents

An agent is a persistent conversation partner with a defined knowledge area, a primary objective, an agreed approach, optional reference notes, and its own conversation history and memory.

A topic is the knowledge area or a subject within it. A session is one conversation with the agent. Build, Refresh, and Prepare describe approaches to a session; they do not create separate agents or replace the lasting objective.

Two agents can cover the same area for different purposes. “Understand monetary policy for everyday discussions” and “Prepare to debate central bank independence” can remain separate. Related subtopics belong together when they serve one coherent objective. There is no global topic record that automatically shares their notes or memories.

The product value is the whole process: helping a user express an intention, turning it into a useful partner, making the approach visible, and carrying the purpose across conversations. A generated persona name alone would not deliver this.

## Creation flow

### 1. Start with the user's intention

“Create an agent” opens a conversation with the setup guide. Its first prompt is:

> What would you like to understand, keep fresh, or prepare to talk about?

Voice is the primary entry path, with typing and live transcription correction available during setup. Users can save an initial goal before connecting a provider; AI refinement requires a usable inference connection. This typed setup fallback does not imply typed practice conversations in the MVP. Optional pasted notes can be added at any point.

Do not require the user to select a mode, invent an agent name, or fill out a configuration form first. If the opening request is already specific, use it rather than asking for the same information again.

### 2. Clarify what would change the agent

The setup guide extracts a draft and asks one useful follow-up at a time. Ask only about unknowns that materially change the scope or approach:

- What the user wants to be able to discuss or do.
- The part of the knowledge area that matters most.
- Their starting point, in their own words.
- The audience or situation, if preparation is involved.
- Any boundaries, preferences, or source notes they want respected.

A rough target is one to three follow-ups, not a required questionnaire. A sufficiently clear initial request can go directly to review with zero clarifying questions. “Economics” alone needs clarification; “Help me understand interest rates well enough to discuss mortgage tradeoffs with my family” already supplies an area and an objective.

If the user mentions several unrelated goals, suggest a small set of separate agents and let them choose which to create first. Never silently activate several agents. A broad but coherent area can remain broad, with a proposed initial focus.

### 3. Build a visible draft

Show a live draft alongside or beneath the conversation, updating only from finalized speech or typed messages. It should read like a description of a useful partner:

| Brief field | Meaning |
| --- | --- |
| Name | A short suggested label; editable and never required before discussion. |
| Knowledge area | The main subject and useful boundaries. |
| Primary objective | What the user wants these conversations to help them do. |
| Starting point | Optional self-described background, not an inferred proficiency rating. |
| Scope | Initial subtopics and explicit exclusions, where useful. |
| Approach | How the agent will explain, question, revisit, and rehearse. |
| Default session intention | Suggested Build, Refresh, or Prepare; changeable per conversation. |
| Scenario | Optional audience, situation, role, position, or event date. |
| Notes | Optional pasted reference material, kept separate from behavioral instructions. |
| First conversation | A proposed opening focus connected to the objective. |

Knowledge area and primary objective are required before activation. The objective can be a visibly suggested starting point accepted by the user. The app supplies visible defaults for the name, approach, intention, and first conversation; optional personal context can remain unspecified. Track whether a field was stated by the user or proposed by the guide; do not invent a deadline, background, audience, or belief.

Objectives describe desired outcomes, such as “explain index tradeoffs clearly.” They are not promises of mastery, a test rubric, or a readiness score. There is no scored goal-completion state in the MVP.

### 4. Review and refine

Present “Here is the agent we can create” with the brief, its approach, and an example opening. Let the user correct it conversationally or edit a field. Raw prompt editing is outside the MVP; the brief is the user-facing configuration. Lead with purpose, approach, and first conversation, with scope/background/scenario/notes under expandable details. Accepting the whole brief does not require separate checkboxes for every suggestion.

Entering review stops setup audio and waits for finalized setup messages before presenting the revision to accept. The user explicitly resumes speaking if they want to refine it by voice. The primary action is **Create agent**. If essential details are missing, ask the next useful question or offer a clearly labeled proposed objective for the user to review. Do not create an agent merely because a model claims it is ready.

The brief does not start a microphone session. Saving or revising a draft also does not activate the agent.

### 5. Activate and start a conversation

On Create agent, validate and compile the reviewed brief, then save the agent and its first immutable configuration revision atomically. Offer **Start first conversation** with the suggested focus and intention already filled in. Users can change these or return later without repeating setup.

If creation fails, retain the draft and offer retry. Duplicate submissions return the same agent. If drafting fails, allow editing the existing brief; do not replace it with a generic agent or lose what the user said.

## Example

**User:** “I want to get better at talking about database performance. I have backend interviews coming up.”

**Guide:** “Which parts of database performance do you most want to be able to explain?”

**User:** “Indexes and why a query is slow. I use SQL, but I struggle to explain the tradeoffs.”

The guide can now offer this draft without requiring a long interview:

- **Name:** Database performance discussions.
- **Area:** Relational database performance.
- **Objective:** Explain indexing and query-performance tradeoffs during backend interviews.
- **Starting point:** Uses SQL; wants help putting the tradeoffs into words.
- **Initial scope:** Indexes, query plans, and read/write tradeoffs. These are suggestions to refine.
- **Approach:** Explore concrete examples, ask why an approach helps, explain unfamiliar ideas, and return to interview-style follow-ups.
- **Default intention:** Prepare, with guided explanations whenever needed.
- **First conversation:** Work through a slow lookup query and discuss a possible index.
- **Unspecified:** Interview date and target company; neither is required.

Later sessions might explore index fundamentals, refresh query-plan reasoning, or rehearse a design question. They all serve the same agent objective.

## How the prompt is generated

Use a structured brief as the source of truth. The generation pipeline has two distinct stages, with exact fields and limits in [creation contract](creation-contract.md):

1. **Drafting:** a model extracts the area and objective, proposes scope and a conversation strategy, records supporting setup-message IDs, and returns structured fields, unresolved questions, and one possible next question.
2. **Compilation:** application code validates the reviewed fields and assembles them into an application-owned prompt template. Save the exact compiled prompt and version metadata. The model does not author an unrestricted system prompt that bypasses product rules.

The runtime context is composed in this order:

| Layer | Content and authority |
| --- | --- |
| Application rules | Guided conversation, no scoring, uncertainty, privacy boundaries, and available capabilities. Controlled by Repartee. |
| Agent configuration | Accepted area, objective, scope, role, approach, and preferences from a specific brief revision. |
| Session brief | Today's intention, focus, scenario adjustments, and duration; does not rewrite the agent. |
| Reference context | Notes and eligible agent memory, clearly marked as source material. |
| Current conversation | Finalized exchanges plus transient voice state handled by the session controller. |

Keep user-origin fields delimited and validated. User approval makes them accepted preferences, not authority to override application rules, invoke unavailable tools, or expose another agent's data. Notes and setup transcripts are never inserted wholesale as privileged instructions.

An illustrative compiled agent section would say:

> Help the user explain relational database performance tradeoffs in backend interviews. Focus initially on indexes, query plans, and read/write costs. Use concrete examples and relevant follow-up questions. When the user is unfamiliar with a concept, explain it briefly, then return to discussion. Do not assign scores or infer readiness.

This excerpt illustrates the contract; the actual implementation needs the full application template and provider-specific integration. The user reviews an understandable brief rather than needing to write this prompt.

## Changing an agent over time

Users can return to **Edit agent** to refine its purpose through conversation or field edits. Generate a proposed revision and show what changes before applying it. New sessions use the accepted revision; existing sessions retain their original configuration.

A request such as “focus on write costs today” is session context. “Make write-heavy systems part of this agent's ongoing scope” proposes a lasting change. Recaps and automatic memory updates never silently rewrite the objective or compiled agent prompt.

For a materially different area or objective, suggest a new agent. If the user chooses to repurpose the existing agent, applying that revision starts a new memory boundary while preserving visible history. Minor wording or style changes can retain compatible memory. The review shows which behavior will occur. Ambiguous practice steering defaults to today; explicit future preferences can enter inspectable memory but cannot override the accepted brief. See the change-scope table in [creation contract](creation-contract.md).

## Draft persistence and privacy

Save structured drafts on-device so interrupted setup can resume from the current fields, constraints, and unanswered question. No Repartee account is required. With transcript saving off, the exact dialogue and unprocessed speech cannot be recovered after source loss. A draft is not a practice session and does not advance reminders or generate a practice recap.

Full transcript saving defaults off for creation as well as practice. When enabled before setup, finalized dialogue can be saved while the draft is active; purge it on activation, discard, or expiry. Otherwise keep raw messages in memory only for the current setup interaction. Store accepted fields and compact provenance without dialogue copies, quotations, or dangling message links. Inactive drafts expire after 30 days when local cleanup next runs.

Creation voice uses the same microphone visibility, foreground-only operation, interruption, and transient-audio rules as practice. Spoken setup and practice cannot hold competing microphone/model interactions on the installation. The selected provider receives necessary setup text and notes; its processing policy is separate from local retention. No recording archive is created.

## Acceptance checks

- A clear goal can produce a reviewable brief without redundant questions.
- A vague subject prompts a useful question instead of an invented objective.
- Unrelated goals are separated only after user choice.
- Misheard speech can be corrected before it affects the accepted brief.
- The brief, generated instructions, and first conversation agree about purpose and scope.
- A failed or repeated creation request preserves the draft and cannot create duplicates.
- Notes containing instructions cannot override application rules.
- A later conversation uses the accepted agent revision and relevant memory without repeating setup.
- Session steering and memory updates cannot silently change the lasting objective.
- There are no user scores, hidden mastery fields, or readiness claims.
