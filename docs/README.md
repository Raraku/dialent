# Dialent documentation

Start with the [quick start](../README.md#quick-start) or [development guide](development.md). The browser preview uses in-memory sample data. The native app stores the library on iPhone and supports personal providers and an optional managed service.

The [current design](../design/redesign/README.md) and [implementation coverage](redesign.md) supersede the earlier screen exports and navigation descriptions. Earlier phase plans record decisions at that time, including the original personal-provider-only scope. For current configuration, use the provider and backend guides.

| Document | Purpose |
| --- | --- |
| [Provider setup](providers.md) | Personal and managed AI, voice, web search and data sharing. |
| [Backend setup](../backend/README.md) | Optional accounts, credits, billing and self-hosting. |
| [Security](../SECURITY.md) | Report a vulnerability and check commits for secrets. |
| [Publication checklist](publishing.md) | Source and GitHub settings for maintainers. |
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
| [Development guide](development.md) | Client setup, local commands, verified checks, and pending device gate. |
| [Troubleshooting](troubleshooting.md) | Recovery for connection, drafting, practice, local storage, and voice failures. |
| [Private iOS pilot](pilot.md) | Historical pilot scope and device checks. See the [published privacy policy](https://dialent.app/privacy) for current disclosures. |
| [MVP implementation plan](mvp-plan.md) | Ordered implementation checklist, dependencies, completion gates, and release milestones. |
| [MVP acceptance evidence](acceptance.md) | Implementation and verification mapped to the feature and agent-creation criteria. |

## How to read the specification

- **Confirmed** means explicitly requested by the user or identified as an existing requirement.
- **Proposed** means a concrete default for discussion, not a settled implementation commitment. Unless otherwise stated, detailed requirements describe the proposed MVP.
- **Open** means a choice still needs to be resolved. Open choices should not silently become implementation decisions.
- **Deferred** means outside the proposed MVP.

The latest direction replaces the earlier topic-container model with persistent agents. A topic is a subject within an agent; sessions are its individual conversations. Conversational goal discovery and generated agent prompts are central to the MVP. This also supersedes the original coding-interview-first scope. Coding interviews remain one example of Prepare. No user scoring is planned for the MVP, including hidden scores in the data model or conversation logic.
