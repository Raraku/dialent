# UI implementation

> Superseded for screens and navigation by the [11 November redesign](redesign.md).
> The earlier specification below is retained as historical context.

The Expo preview implements the six screens in [the supplied design exports](../design/). The exported screenshots and HTML determine the visual direction where their pale blue surfaces differ from the paper palette in the original written specification. The app uses native React Native views and local artwork and fonts; the design HTML is a reference.

| Design | Implementation | Working interactions |
| --- | --- | --- |
| [Agents home](../design/agents_home/screen.png) | [Agents tab](../src/app/(tabs)/index.tsx) | Revisit and active agent cards, setup shortcuts, draft resumption, seeded goals, tabs. |
| [Goal clarification](../design/goal_clarification_draft/screen.png) | [Creation draft](../src/app/create.tsx) | Type a goal, refine the area and approach, choose an intention, add notes, save, resume, and review. |
| [Review brief](../design/review_agent_brief/screen.png) | [Brief review](../src/features/agents/brief-review.tsx) | See the exact reviewed purpose, approach, opening, and scope; refine or create the preview agent. |
| [Session setup](../design/session_setup/screen.png) | [Setup](../src/app/agents/[agentId]/setup.tsx) | Build/Refresh/Prepare, editable scenario and focus, target length, and per-session transcript preference. |
| [Active conversation](../design/active_spoken_conversation/screen.png) | [Conversation preview](../src/app/sessions/[sessionId]/index.tsx) | Authored dialogue, active-time counter, interruption, mute, pause/resume, and an always available control dock. |
| [Recap and continuity](../design/session_recap_continuity/screen.png) | [Session recap](../src/app/sessions/[sessionId]/recap.tsx) | Sample recap sections, a return to the agent, the suggested topic in a five-minute Refresh setup, and a temporary revisit marker. |

The shared [editorial components](../src/ui/editorial.tsx) supply the masthead, cards, pills, icon actions, and metadata rows. [Primitives](../src/ui/primitives.tsx), [theme tokens](../src/ui/theme.ts), and [bundled type and artwork](../assets/editorial/) provide consistent layouts for the designed screens and for agent detail, History, Settings, and editor sheets. Light mode follows the exports; dark mode retains the same hierarchy with its own contrast colors.

## Preview behavior

- Review uses the current typed goal and the chosen area, intention, and approach. The quick starts and the history draft have authored suggestions. Other goals require the user to enter an area. No model generated the brief.
- Creating an agent publishes the reviewed draft revision and its optional pasted notes in one in-memory update. Stale reviews are rejected; creating an agent consumes that draft. Editing an existing agent continues to require a reviewed change, with a separate choice for changing its purpose.
- Starting a session captures the transcript preference and the brief revision. The timer excludes paused time. Leaving the active screen pauses it; setup can reopen it. Ending adds one preview entry to History.
- The active dialogue and existing recap are clearly marked as examples. Finishing a preview cannot invent a recap. The sample recap retains its original brief reference, and its suggestion can start another practice setup only for the same agent and memory epoch.
- The audio timeline illustrates the design without playing a recording. The revisit action marks a date for the current run and schedules no notification. The app makes no audio capture or inference request and saves no transcript. The preview resets when reloaded.

See [development and verification](development.md) for the simulator setup. The production speech, BYOK, and local persistence work remains tracked in the [MVP plan](mvp-plan.md).
