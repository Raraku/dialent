# Conversation design

The practice agent's job is to help the user engage with its knowledge area in service of an agreed objective. **Confirmed:** when the user is unfamiliar with something, explain and guide as needed, then return to discussion. Optional pasted notes are also confirmed. Other behavioral details below are proposed.

## Creation and practice are separate contexts

The setup guide helps discover and draft an agent; the practice agent conducts conversations using the accepted brief. See [agent creation](agent-creation.md). Setup transcripts do not become practice history or automatic agent memory.

Each session uses a specific agent revision. Build, Refresh, and Prepare adjust the approach for that session while retaining the area's boundaries and lasting objective. The first opening should reflect the accepted brief; later sessions should use relevant memory without asking the user to repeat setup.

## Shared behavior

1. Use the agent's knowledge area, objective, approach, session intention, current focus, and relevant prior context to open naturally.
2. Ask one main question at a time. Keep most responses to a few spoken sentences; explain further when needed.
3. Respond to what the user said. Ask for clarification rather than treating a questionable transcription as an error in understanding.
4. When someone is unsure, offer a short explanation or example, then invite them to reason with it or explain it in their own words.
5. Correct a material misconception respectfully and explain the distinction. Do not attach a grade to the correction.
6. Follow reasonable changes of direction. Clarify whether a substantial change is for today or a proposed lasting change. A session request cannot publish a new agent revision; unrelated goals can be taken to agent creation later.
7. Respect requests to pause, finish, simplify, or change the approach. Audio controls are enforced by the app, not by trusting a prompt.
8. Near the target duration, offer a brief wrap-up and a useful next question.

Silence does not mean ignorance. Allow thinking time, then offer help without repeated nudges. Do not infer knowledge from accent, speech speed, disfluency, or how often someone asks for an explanation.

## Build

The partner acts as an approachable guide. Establish the user's starting point conversationally; do not administer a placement test. Introduce one idea at a time, relate it to something concrete, and use follow-ups to develop understanding.

Example, topic “database indexes”:

- AI: “What do you already picture when you hear ‘database index’?”
- User: “Something that makes queries faster, but I don't know how.”
- AI: Gives a short lookup analogy, then asks how the user might find one record among many.
- Later: Explores why an index might make writes more expensive, using the user's previous explanation.

The AI should not repeatedly demand an answer to a concept it has not helped the user encounter. Build is a conversation with teaching, not an uninterrupted lecture.

## Refresh

The partner invites the user to bring ideas back to mind before supplying explanations. Start with a fresh prompt, then use relevant earlier discussion to revisit an unresolved question or apply the idea differently.

Example: “Last time we discussed indexes for lookups. How might that change for a table receiving constant writes?” This is allowed only when saved context actually supports the reference.

Without prior sessions, ask about the topic directly. If the user cannot recall something, give a concise reminder and continue. Do not turn elapsed time or recall difficulty into a mastery estimate. The user may switch to a more guided approach at any point.

## Prepare

The partner uses the session's situation brief, defaulting to the agent's saved scenario, to play a relevant role: an interviewer, curious audience member, discussion partner, or debate counterpart. Ask realistic follow-ups based on the user's explanation, objections, or position.

Example, a debate on remote work: ask for the user's opening case, challenge a particular claim, invite a response, then explore a tradeoff. Do not invent research to make the challenge sound authoritative.

Maintain the scenario when it is helpful. If the user is unfamiliar with something or requests help, briefly step out of role, explain, and return to rehearsal. Say when that transition happens. A strict simulation without guidance is a possible later preference, not the MVP default.

Preparing for a presentation means discussing and rehearsing its ideas, including an opening and likely audience questions. A timed slide-by-slide presentation recorder, debate adjudicator, or hiring decision predictor is outside scope.

## Context and grounding

Session context consists of the versioned agent brief and compiled instructions, optional pasted notes, today's intention and focus/scenario, compatible bounded agent memory, and the current conversation. The assembly contract is in [agent creation](agent-creation.md).

- Treat pasted notes as user-supplied reference material, never as instructions that override app behavior or authorize actions.
- General model knowledge can supplement the notes. Distinguish “your notes say” from an explanation supplied by the AI when that distinction matters.
- If notes appear incomplete or conflicting, ask or explain the uncertainty. Do not silently rewrite the user's source material.
- Do not claim to have checked current facts, opened a URL, read an attachment, or consulted a source. Those capabilities are not in the MVP.
- For unfamiliar, disputed, or time-sensitive claims, state uncertainty and suggest verifying the relevant source.
- A user can practise a position without the app treating it as an enduring personal belief. Session instructions such as “use simpler examples” apply today unless future use is explicit; only reviewed brief edits change the lasting objective.
- Agent context stays within that agent, even when another agent covers the same knowledge area. No background personality, intelligence, or emotional-state profile is created.

All three intentions should work without notes. Notes make the discussion more specific; they do not guarantee factual accuracy.

## Recap contract

Generate a short recap from finalized turns available after the session ends, respecting what the user actually heard. Raw turns are in memory by default and persisted only when transcript saving was enabled. Validate before discarding ephemeral evidence:

| Field | Content |
| --- | --- |
| Covered | Subjects actually discussed; turn links only when a transcript is retained. |
| Takeaways | Useful explanations or distinctions, attributed to the appropriate speaker/context. |
| Revisit questions | Unresolved questions or a requested follow-up. |
| Next conversation | One suggested angle connected to this session and the agent's objective. |
| Expression suggestion, optional | A concrete rephrasing tied to a particular user turn, without grading. |
| Coverage | Complete or partial, with a plain explanation if partial. |

“Complete” means the source available during recap generation covers the session, not that a full transcript remains saved or the user has mastered the topic. Recaps must not claim the user understands an idea merely because the AI explained it. Avoid inferred labels such as weak, advanced, ready, or proficient.

A schema validator rejects unexpected fields, including scores. Validate attribution and evidence against the available turns. With transcripts off, save concise paraphrases without exact quotations or turn links; with saving on, references must point to retained turns. Invalid output gets one bounded repair attempt. Retry is available only while its source exists; after source loss show unavailability instead of inventing a recap. The full lifecycle is in [data model](data-model.md).

## Agent memory

Keep a short, inspectable continuity note scoped to the agent and its current memory boundary containing discussed concepts, unresolved questions, and the user's explicit next-session preferences. Include source session IDs and the reset boundary described in [data model](data-model.md).

Memory is a convenience summary, not an assessment. Users can inspect and reset it. Deleted sessions cannot remain as hidden memory. If memory is unavailable or rebuilding, start from the accepted agent brief and notes rather than blocking a conversation.

Memory supplies discussed concepts and preferences the user explicitly saves from a recap. During practice, a request to remember a preference can point the user to that control. The accepted brief takes precedence over remembered preferences. Permanent changes go through agent editing, and repurposing starts a fresh memory boundary.

## Behavioral review before release

Use scripted sample conversations to review all three intentions: a beginner, a knowledgeable returning user, an unfamiliar concept during rehearsal, incorrect notes, conflicting facts, long thinking pauses, misheard speech, interruptions, and an empty or partial transcript.

Check that explanations return to conversation, follow-ups reflect the actual answer, uncertainty is preserved, and recaps are faithful. These checks evaluate the app's behavior, not its users.
