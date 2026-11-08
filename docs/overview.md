# Repartee — product overview

Status: working specification. React Native with Expo, the three product goals, persistent agents created through goal discovery, optional pasted notes, guided conversation, and no MVP scoring are confirmed. Open-source development and on-device agents, notes, recaps, and memory with optional transcripts are also confirmed. Phase 1 selects user-supplied inference without a Repartee account/backend; details are in [decisions](decisions.md).

## What the app does

Repartee helps users create a conversation partner around an area of knowledge and a related objective. Users begin by describing what they want to understand, keep fresh, or prepare to talk about. Repartee helps clarify that intention, drafts an agent, and generates the instructions that shape its conversations.

Each agent has a lasting purpose and can support many spoken conversations. It asks relevant questions, explains when useful, and remembers appropriate context from previous sessions. Repartee is the working title.

The app will use React Native with Expo. iOS first and English remain working defaults; Android is deferred. Users configure one OpenAI-compatible text endpoint and API key, with OpenAI as the default URL. Their saved content lives on the phone; the chosen inference provider receives the text context needed to respond. No Repartee account or hosted user database is required.

## The three goals

| Goal | User need | What conversations should provide |
| --- | --- | --- |
| Build familiarity | “I want to understand this well enough to talk about it.” | Concepts, examples, and opportunities to explain ideas in the user's own words. |
| Retain familiarity | “I know this, but I want to keep it fresh.” | Recall, relevant return discussions, and new angles on familiar ideas. |
| Prepare for a vocal session | “I need to talk about this in a particular setting.” | Rehearsal shaped by audience, purpose, and situation, with relevant questions and objections. |

These goals inform the agent's objective and approach. Build, Refresh, and Prepare also provide useful session intentions, without being levels to unlock or mandatory choices before explaining a goal.

An agent for explaining database performance in interviews might support a guided discussion of indexes, a later refresher, and an interview rehearsal. The knowledge area and objective provide continuity across those sessions.

## The central product experience

The user should not need to know how to write a good prompt. Creating the agent is itself a conversation: describe the goal, clarify the few details that matter, review a plain-language brief, and refine it until it fits.

Repartee turns that brief into a consistent conversation approach, an opening focus, and a generated prompt. Returning to the agent preserves its purpose and relevant history. The product's value rests on making this goal-to-agent process useful, understandable, and repeatable.

See [agent creation](agent-creation.md) for the proposed flow, a worked example, and the prompt-generation contract.

## Product model

| Concept | Meaning |
| --- | --- |
| Agent | The persistent partner: one primary knowledge area, a related objective, an approach, optional notes, and its own memory and history. |
| Topic | The knowledge area or a subtopic discussed with the agent; not a separate top-level container in the MVP. |
| Objective | What the user wants conversations with this agent to help them do. |
| Agent brief | The understandable, editable description from which instructions are generated. |
| Session | One conversation with an agent, using a particular intention and focus. |
| Scenario | The speaking situation for preparation, saved on the agent or adjusted for one session. |
| Recap / agent memory | A summary of one conversation / bounded continuity across the agent's conversations. |

Two agents can cover the same knowledge area for different objectives. They do not automatically share history or memory. Related subtopics can belong to one agent when they serve its purpose.

## The core loop

1. Describe a goal in a creation conversation.
2. Refine and review the proposed agent, including its area, objective, and approach.
3. Create it; Repartee generates and saves its prompt configuration.
4. Start a spoken conversation using a suggested intention and focus, adjustable by the user.
5. Read the recap and return to the same agent for further conversations.

Returning users can start directly from an existing agent. They do not recreate its brief or repeat the initial discovery flow each time.

## Audience and principles

The audience includes students exploring concepts, professionals refreshing knowledge, people preparing for debates or presentations, and candidates rehearsing interviews. Coding interviews are one example, not the MVP boundary.

- Start from the user's intention and ask only clarifying questions that change the agent.
- Make the proposed purpose and approach visible before creation.
- Support explanations as well as recall, then return to conversation.
- Let users steer a session without silently rewriting the lasting objective.
- Keep memory relevant to one agent and under user control.
- Be honest about uncertainty in generated explanations and pasted notes.
- Describe activity and useful next steps without grading the user.

## MVP boundary

The proposed MVP includes conversational agent creation, reviewable briefs and generated prompts, locally saved agents, multiple voice sessions per agent, live text, optional saved transcripts, recaps, bounded agent memory, a BYOK endpoint, and a revisit mechanism. Full transcript saving and local reminders default off. The first voice candidate uses on-device recognition, text inference, and native speech synthesis, subject to physical-device testing.

**Scoring users is outside the MVP.** There are no grades, correctness percentages, proficiency levels, rankings, readiness ratings, or hidden mastery scores. Objectives guide conversations; the app does not certify that a user has achieved them. Factual explanations, corrections, and concrete expression suggestions remain useful.

Deferred capabilities include raw prompt editing, agent marketplaces or sharing, autonomous external actions, file uploads, web research, code execution, flashcards, multiplayer, subscriptions, and full debate or presentation simulation engines. An agent is a configured conversation partner, not an independently running task.

## What success means

Validate whether people can express a rough goal, recognize themselves in the proposed brief, have a useful first conversation, and return to the same agent. Use pilot feedback and local diagnostics to assess creation abandonment, draft edits, time to first conversation, and repeat use. Hosted analytics is outside the baseline; sharing feedback must not silently upload goals or conversations.

Optional usefulness feedback and product-use metrics do not establish learning gains or measure individual knowledge. Conversation reliability and latency are separate operational measures.

See the [documentation index](README.md) for the detailed specification.
