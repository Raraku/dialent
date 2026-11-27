# Repartee documentation

This is the working product and technical specification for Repartee, an Expo/React Native app where users create persistent agents around knowledge areas and objectives, then build familiarity, retain it, and prepare to speak through multiple conversations.

Phase 1 decisions and the Phase 2 product specification are complete. The baseline is an open-source app with on-device data and user-supplied inference, with no Repartee account or backend. The Phase 3 Expo preview builds and opens on the iPhone 17 Pro simulator. Phase 4 starts with native playback and mocked replies; live inference and physical-device speech validation remain pending. Start with the [development guide](development.md) to run the preview and see verified results.

| Document | Purpose |
| --- | --- |
| [Current redesign](redesign.md) | Authoritative full-app design, migration coverage and verification. |
| [Overview](overview.md) | Product goals, agent/session model, core loop, and scope. |
| [Agent creation](agent-creation.md) | Goal discovery, draft/review flow, generated prompts, and agent revisions. |
| [Creation contract](creation-contract.md) | Brief/draft schemas, provenance, review rules, compiler inputs, and change scope. |
| [Creation examples](creation-examples.md) | Twelve worked cases, return loop, failure handling, and desk walkthrough evidence. |
| [Features](features.md) | Proposed MVP behavior and observable acceptance criteria. |
| [Design](design.md) | Mobile wireframes, navigation, visual/component defaults, conversation states, and recovery. |
| [Conversation design](conversation-design.md) | How the AI behaves in Build, Refresh, and Prepare. |
| [Technical architecture](technical.md) | Expo client, local storage, inference/speech adapters, privacy, and validation. |
| [Data model](data-model.md) | Local entities, lifecycle, optional transcript retention, and service boundaries. |
| [Decisions](decisions.md) | Confirmed requirements, selected defaults, and remaining gates. |
| [Phase 1 decisions](phase-1-decisions.md) | Cost/storage choices, BYOK and account research, sources, and feasibility gates. |
| [UI components](components.md) | Shared controls, agent/conversation components, preview interactions, and verification. |
| [Voice Lab](voice-lab.md) | Native playback, interruption, and on-device recognition experiment. |
| [Apple speech settings](apple-speech.md) | Recognition engines, model downloads, installed voices, speed, and local previews. |
| [Development guide](development.md) | Current scaffold, local commands, verified checks, and pending device gate. |
| [Troubleshooting](troubleshooting.md) | Recovery for connection, drafting, practice, local storage, and voice failures. |
| [Private iOS pilot](pilot.md) | Tester description, privacy and deletion copy, and distribution prerequisites. |
| [MVP implementation plan](mvp-plan.md) | Ordered implementation checklist, dependencies, completion gates, and release milestones. |
| [MVP acceptance evidence](acceptance.md) | Implementation and verification mapped to the feature and agent-creation criteria. |

## How to read the specification

- **Confirmed** means explicitly requested by the user or identified as an existing requirement.
- **Proposed** means a concrete default for discussion, not a settled implementation commitment. Unless otherwise stated, detailed requirements describe the proposed MVP.
- **Open** means a choice still needs to be resolved. Open choices should not silently become implementation decisions.
- **Deferred** means outside the proposed MVP.

The latest direction replaces the earlier topic-container model with persistent agents. A topic is a subject within an agent; sessions are its individual conversations. Conversational goal discovery and generated agent prompts are central to the MVP. This also supersedes the original coding-interview-first scope. Coding interviews remain one example of Prepare. No user scoring is planned for the MVP, including hidden scores in the data model or conversation logic.

The Phase 1 baseline supersedes the earlier hosted-account/backend design. Saved recaps and memory provide continuity; full transcripts default off. The latest scope uses one OpenAI-compatible endpoint and API key. Additional integrations and account sign-in are deferred. The decision register records changes affecting multiple documents. Technical reference links were reviewed on 8 November 2026; package versions and provider capabilities must be checked again when implementation starts.
