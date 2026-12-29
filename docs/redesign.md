# Redesign implementation

The 11 November redesign supersedes the original screen designs and navigation.
The authoritative references are [the complete screen canvas](../design/redesign/Dialent%20Redesign.dc.html)
and [the interactive prototype](../design/redesign/Dialent%20Prototype.dc.html).
The prototype demonstrates interactions with sample dialogue; production speech,
inference, persistence and error handling must remain real.

## Public source verification

- [x] Document the sample-data preview with Home, Practice and Recap screenshots and link the [provider setup](providers.md) and [security checks](../SECURITY.md).
- [x] Verify that a build without managed settings works and that Expo rejects credentials in service URLs and unexpected billing key formats. See [configuration tests](../tests/integration/public-config.test.ts).
- [x] Run the client checks, web and iOS exports, browser flows and Go race tests without live accounts. Follow the [publication checklist](publishing.md) for GitHub settings.

## Hosted credits and self-hosting

- [x] Offer guest checkout and optional Apple linking on servers that advertise guest credits. Preserve the Apple sign-in flow with the original self-hosted service.
- [x] Keep guest access in the iPhone Keychain across library resets. Isolate sandbox and production sessions, and support guest deletion.
- [x] Cover legacy catalogs, guest purchases, app verification and billing identity changes with client tests. See [provider setup](providers.md).
- [ ] Verify the combined guest and Apple linking flow with a real sandbox purchase in a signed build.

## First conversation onboarding

- [x] Offer goal entry or browsing on an empty installation. Skip the introduction for existing libraries. Let people speak, type, or edit Build, Refresh and Prepare examples.
- [x] Keep valid goal and brief edits on close and backgrounding. Show resumable drafts on an otherwise empty Home. Unsent clarification answers and partial speech stay out of stored drafts.
- [x] Offer manual creation without sign-in. Save before opening provider setup from a draft. Return to the originating draft or Practice setup without automatically submitting a request or turning on the microphone.
- [x] In configured iPhone builds, show Dialent alongside the personal endpoint. Use the catalog, current balance and localized store prices. Default to the saved Dialent model or the least expensive catalog choice. Require enough credits for one request to finish managed setup. The server still determines starter credits.
- [x] Require consent before managed text requests and check it again at send time. Existing managed selections keep their model and need consent once. Allow pausing in Credits & providers. Confirm new cloud recognition and voice selections separately. Preserve personal keys and the existing transcript preference.
- [x] Open review directly for complete AI briefs with no question or path offer. Allow edits to the first focus and use it for the first conversation. Keep path and single-agent choices available.
- [x] TypeScript, lint, formatting, 271 tests, 24 browser flows, and web and iOS/Hermes exports passed. The SQLite reopen test checks welcome dismissal, transcript defaults, a resumed goal and the published first focus.
- [x] Five additional browser walkthroughs passed with an empty library and simulated device, account and AI responses in an isolated copy. Covered managed sign-in cancellation, insufficient and replenished credits, personal testing, direct review, manual creation, returning to setup, browsing, denied voice permissions and draft resumption. Local captures are in `dist/onboarding.html` (ignored). All preview processes exited and port 8131 was clear. No simulator was started.
- [ ] Verify on a signed iPhone with actual Apple sign-in, StoreKit purchases, personal and managed AI, voice permissions, a spoken conversation and recap, VoiceOver and larger text. Confirm the release starter allowance before promising any free conversations.

## Credits & providers

- [x] Add an iPhone Settings destination for the balance, subscriptions, refills, restore, and AI model choices. Use the existing editorial controls and preserve the library and saved personal inference endpoint.
- [x] Open provider choosers directly from Recognition and Voice in Settings. Put Apple controls, managed service availability, and personal credentials on their respective provider pages.
- [x] Use the chosen recognition and voice providers throughout conversation practice, and the chosen recognition provider for draft dictation. Apple speech remains the default.
- [x] Route opted-in managed inference through the same drafting, conversation and recap interfaces. The [Go backend](../backend/README.md) verifies accounts and purchase events and charges for managed requests.
- [x] Pass the app checks, browser smoke suite, native turn detection checks, unsigned iOS build, and the Go race tests for webhook and managed usage accounting.
- [x] Verify the Recognition and Voice chooser flows in simulator build 9, including Apple controls and personal provider forms. Saved provider selections persisted across the update from build 8.
- [ ] Verify a signed iPhone build with live provider credentials and complete sandbox purchase, renewal, refill, refund and restore flows. Check cloud latency, audio routes and lock-screen continuity on device.

## Required implementation and verification

The redesign and verification below are complete. Existing physical-device pilot
checks remain documented separately; this change does not claim new live-provider
or microphone quality results.

- [x] Warm paper and forest palette, matching dark palette, Newsreader/Inter,
      rounded controls, plain grouped lists and focused headers throughout.
- [x] Home: date/greeting, one due/continuation hero, quiet agent/draft rows,
      floating New agent action, avatar settings. No global tab bar.
- [x] Empty home/onboarding: goal-led introduction and three starter examples.
- [x] Agent: next conversation hero, direct Start, editable setup chip, last
      takeaway, links to Conversations, What it remembers, Revisit, Brief & notes.
- [x] Per-agent history: intention filters, month groups, focus-led rows,
      recap/transcript/partial/earlier-brief statuses and empty state.
- [x] Memory: readable source-linked items, individual removal, scoped reset.
- [x] Setup bottom sheet: editable focus, Build/Refresh/Prepare, 5/10/15 minutes,
      inline preparation situation, compact connection/transcript options.
      Start bypasses setup when ready; permission/connection problems stay actionable.
- [x] Creation: speech-first goal, typed alternative, conversational clarification,
      evolving brief above composer, review/refine/save, notes and field editing.
      Unrelated goals can be split while preserving the other as a draft.
- [x] Brief/notes: plain editors, voice revision, changed-fields-only review,
      new-agent/repurpose choice with accurate memory/history scope.
- [x] Practice: large current words plus preceding turn, honest audio state,
      mute/interrupt-or-finish/pause controls, always-visible End, transcript sheet,
      explicit resume, ended recovery, audio and lifecycle correctness.
- [x] Spoken replies follow the current rendered line as it nears the bottom of
      the conversation viewport. Touching, dragging, and drag momentum suspend
      following until one second of idle time. Pausing and open sheets suspend it.
- [x] Recap: covered/keeping/revisit/next sections, pending/unavailable variants,
      back-to-agent action, direct next start, retained transcript and source links.
- [x] Revisit: cadence choices, native time picker, device time zone, separate
      notification opt-in, denied-permission explanation and settings link.
- [x] Agent menu, archive/restore, archived list and scoped deletion.
- [x] Avatar settings: grouped connection/usage/transcript/permissions/privacy/
      archive/voice-lab/licenses rows. No account or hosted storage introduced.
- [x] Apple Recognition and Voice settings: model/voice discovery, explicit model
      download, saved choices, local tests/previews and lifecycle cleanup.
      See [Apple speech settings](apple-speech.md).
- [x] Connection: first-use test-and-continue, advanced settings disclosure,
      saved/paused summary, edit/share/disconnect, preserve saved credentials.
- [x] Privacy: on-device/sent/never-kept explanations and scoped data deletion.
- [x] Usage, voice lab, licenses, startup failures and missing-record recovery
      follow the same typography and list language, including empty states.
- [x] Verify all routes and core flows in light/dark at phone sizes, run type,
      lint/domain/integration/browser checks and native bundle checks. Inspect
      rendered screens against the new references; document remaining device gates.
- [x] Shut down task simulators and temporary servers and verify cleanup.

Existing local agents, endpoint credentials, notes, sessions and recaps must survive
the migration. Source provenance and permission explanations must stay accurate.
No scoring, hosted account, additional provider integration or automatic paid test
is part of this redesign.

## Verification evidence (11 November)

- TypeScript, ESLint, formatting and 171 domain/integration tests pass.
- Twelve redesigned browser flows pass against a temporary loopback-only static
  server. Coverage includes private draft resumption, creation/review, setup guards,
  live preview controls, per-agent history, notes, revisions, revisit and recovery,
  plus 320px/430px light/dark layout checks.
- Web and iOS/Hermes bundles export. A Release simulator build including the native
  time picker compiles successfully. A native XCTest on one reused iPhone 17 Pro
  simulator (iOS 26.4) passed goal entry, brief review, creation, setup permission/
  connection guards, explicit sheet dismissal, native time picker, agent menu and
  saved-agent persistence after a cold launch. The simulator was shut down by a
  cleanup trap. The simulator build was locally signed without a provisioning
  profile; it does not verify real-device Keychain access.
- All 42 fixture screen states rendered successfully in light and dark (84
  screenshots). Contact sheets and individual captures were inspected, including
  native-only connection/voice states, pending/unavailable recaps, source links,
  editors, onboarding, and recovery. Fixtures ran in a disposable copy of the
  actual components with synthetic storage, voice and provider ports; no preview
  hooks were added to production code. A local gallery is available at
  `dist/redesign-verification/index.html` (generated output, ignored by Git).
- SQLite version 13 adds a local onboarding flag. An explicit version 12 upgrade
  test preserves agents, notes, transcript settings and endpoint metadata. Individual
  memory removal and scoped transcript/draft deletion are verified after reopening.
- Recap takeaway source IDs are kept only with retained transcripts and are removed
  with transcript deletion. Existing records without per-takeaway IDs remain readable.
- Real microphone/Bluetooth/interruption checks and billable provider quality checks
  from the original pilot remain separate physical-device gates; fixture results
  do not prove them. No paid inference was used for this redesign verification.

## Development-client update

The new native date/time picker is pinned to Expo’s recommended 9.2.1 version.
See the [Expo package documentation](https://docs.expo.dev/versions/latest/sdk/date-time-picker/).
On November 11, 2026, the Debug development client was rebuilt with this native
module and an embedded JavaScript bundle, signed, installed in place on the
reconnected iPhone, and launched successfully. The update used the existing bundle
identifier and signing team; it did not uninstall the app or reset local data.
Temporary preview servers and test simulators are stopped after QA.

The speech-following change passes type, lint, formatting, and all 179 tests,
including eight checks for line offsets, scroll bounds, manual gestures, momentum,
idle resumption, and cleanup. The signed iPhone development build also succeeds.

## Apple speech verification

The Recognition and Voice settings pass type, lint, formatting, all 184 tests, and
all 13 browser flows, including tab accessibility and small/large phone layouts in
light and dark. The native Debug build succeeds with the existing iOS 16.4 minimum;
new recognition APIs are guarded for iOS 26 and checked for hardware/locale support.

Four native logic checks passed for saved preference decoding, installed voice
selection and fallback, transcript revisions/finalization, and recognition engine
availability. A native UI check on the user's existing iPhone 18 Pro simulator
(iOS 27.2) passed settings navigation, recognition language selection, local voice
preview, explicit stopping, a checked Slower selection after a cold launch, and
playback stopping on backgrounding. Test changes were returned to en-US and Normal.
The Expo floating debug button was hidden only for the test process so it could
not cover the app's Settings button.

These checks made no AI-provider calls or microphone recordings. Downloading and
transcribing with the Advanced model on supported physical hardware, Bluetooth
routes, and voice quality with downloaded Enhanced/Premium assets remain device
checks. The simulator exposes its own limited voice/model inventory. The existing
simulator is left open for the user; temporary servers and test/build processes
are stopped after verification.

On November 16, 2026, the signed Debug development client was rebuilt and installed
in place on the reconnected physical iPhone 18 Pro (iOS 27.2). A temporary local
capability check reported that Advanced recognition supports en-US but its model
is not installed; Standard recognition is available. The public synthesis API
reported 15 Standard en-US voices, no Enhanced/Premium en-US voices, and Samantha
as the automatic choice. No microphone audio or provider requests were used.
Automated screen checks could not initialize because iOS timed out enabling
automation mode; live recognition and the model download remain user/device checks.
The temporary check apps were removed and Dialent was reopened.

### Downloaded voice discovery

The November 16 voice refresh fix removes the exact-accent filter: voices from
all accents of the selected language are shown, with quality and accent labels.
Choosing a British voice while American English is selected saves the voice and
its British locale together, without changing recognition language. Refresh has
a visible loading state and reports available voice and Enhanced/Premium counts.
The screen also refreshes on Apple's voice-inventory notification and on return
to the foreground; refreshing never replaces the saved preference.

Type, lint, formatting, and all 185 tests pass, including the Martha Enhanced
cross-accent regression and voice/locale selection. The signed iPhone Debug build
succeeds. No simulator or development server was started for this fix.

After reconnecting the physical phone, a fresh native inventory confirmed Martha
(Enhanced), quality Enhanced, locale en-GB, with identifier
`com.apple.ttsbundle.siri_Martha_en-GB_premium`. It was present in the public API
and passed Dialent's native voice eligibility checks. Applying the updated
language filter to that real inventory lists 33 English voices with Martha
(Enhanced) first even when en-US is selected; choosing it produces the correct
en-GB/identifier pair. The temporary capability-check app was removed afterward.
The fixed Debug development client was installed in place on the physical phone
and launched successfully, preserving the existing app container and saved
credentials. These checks verified native inventory and the production filtering
and selection logic; they did not automate tapping Martha or listening to its
preview on the phone.

### Longer spoken replies

On November 17, 2026, the separate 1,000-character limit was removed from the
conversation provider, practice controller, Voice Lab, and native playback.
Spoken requests retain the 2,048-token output limit and the 512 KiB transport
bound. Explicit draft, recap, and connection-probe character limits are unchanged.
Native playback now uses a 90-second no-progress watchdog instead of a total
playback deadline. Existing interruption and foreground controls still apply.

SQLite version 14 preserves existing transcript rows while removing the
assistant-turn character restriction; user turns retain their 4,000-character
bound. Type, lint, formatting, and all 191 tests pass. Regression coverage includes
long JSON/streaming replies, complete/interrupted playback, Voice Lab, and v13
transcript migration with long replies surviving a reopen. The signed Debug
development client builds and was installed in place and launched on the physical
iPhone. These checks used a simulated playback bridge; listening to a longer
reply on the phone remains a device check. No provider requests or microphone
recordings were used for verification.

Later on November 17, all four output token budgets were doubled: connection
tests to 2,048, spoken practice and Voice Lab to 4,096, agent creation and AI edits
to 8,192, and recaps to 4,096. The adapter validation and usage-ledger schema now
accept up to 8,192. Spoken replies still have no character cap. Type, lint,
formatting, and all 191 tests pass, including updated request and stored-usage
checks. The signed development client was rebuilt and installed in place on the
physical iPhone.

### Automatic conversation turns

On November 17, conversations gained native automatic handoff after 1.5 seconds
of quiet following recognized words. Both Apple recognition modes use microphone
level activity plus transcript changes; new activity restarts the pause window.
No initial silence or empty turn triggers inference. Standard recognition's early
phrase finalizations are accumulated while a replacement task captures the rest
of the turn. Only finalized text is sent. Setup dictation and speech tests keep
their manual behavior. **Send now**, **Interrupt**, **Mute**, **Pause**, and End
remain available; unmuting while waiting restarts listening. Existing automatic
listening after partner playback completes the conversational loop.

Type, lint, formatting, and all 193 app tests pass, including automatic draining,
one request per finalized turn, empty-turn handling, and existing mute/end/stale
callback checks with the new native capture method. Standalone Swift checks pass
for the silence boundary, resumed speech, background calibration, duplicate
partials, reset, and phrase accumulation. The signed development build succeeds
and was installed in place on the physical iPhone. These checks did not record
microphone audio or call an AI endpoint. Real microphone accuracy, noisy rooms,
and Bluetooth handoff remain physical listening checks. No simulators or
development servers were started for this change.

### Background voice conversations

Active iOS practice keeps listening and speaking while the app is in the
background or the iPhone is locked. App visibility and the iPhone proximity
sensor tell the partner when the screen is unavailable. It explains charts,
images, and other visual material aloud. While unmuted, the call keeps the
microphone active and passes frames to local recognition only during the user's
turn. Pause, End, and system audio interruptions release the audio session.
Returning from an interruption requires explicit resume. The endpoint and any
enabled search connection are prepared in memory when the call starts or resumes
so locked turns can use the existing Keychain protection.

The development-only Voice Lab compares Martha (Enhanced) and Phonon (Maeve)
using the same authored reply and audio renderer. A spoken countdown hands off
to a fresh synthesis request while the app is backgrounded for the lock-screen
trial. The results show milliseconds from the sample request to first rendered
audio. See [Voice Lab](voice-lab.md#compare-martha-and-phonon) for build and test steps.

On 6 December, the signed Debug build with Phonon and an embedded JavaScript
bundle installed in place and launched on the paired iPhone 18 Pro. The Phonon
CPU runtime rendered the authored sample on the Mac. A disposable iPhone 18 Pro
simulator harness rendered and completed playback for Phonon and Samantha through
the shared audio player. All 248 app tests passed. The Martha comparison and
lock-screen timing trials on the physical iPhone are still pending.

On builds that include Phonon, **Settings → Voice → Voice engine** offers Maeve
for previews and regular conversations. Dialent prepares the model before saving
the selection. It retains the Apple voice and recognition preferences and reports
Phonon playback progress at completed sentence boundaries. See [Apple speech
settings](apple-speech.md#voice).

Dialent build 11 installed in place and launched on the paired iPhone 18 Pro. A
native check on the same device saved and reloaded the engine preference, then
played both sentences locally at 1.15× using the conversation audio category.
With the model loaded, the first audio rendered in 517 ms in that run.

Automated checks cover turn handoff through simulated lock, proximity changes,
silence, mute, interruption, and reuse of the prepared connection while Keychain
reads fail. The iOS simulator build, the iOS bundle export, and standalone Swift
turn detection checks pass. On a physical iPhone, verify several turns across
lock and unlock using a speaker and headphones. Check that covering the proximity
sensor keeps replies usable by voice and that Mute and an incoming call stop the
microphone. The paired iPhone was unavailable during verification.

On 1 December, signed Debug build 2 with the embedded bundle replaced build 1
on the paired iPhone in place. The installed build number, background audio
mode, signing identity, and pre-existing Debug library file were verified.
The cached signing profile was used without the remote push entitlement.
Revisit reminders use device-local scheduling. Remote launch timed out, so
open Dialent on the iPhone and choose **Load embedded bundle** if the Expo
launcher appears. No live conversation or provider request was started during
installation.

### Conversation attachments

Open **Configure conversation** on an agent, then choose **Add attachment**.
The iPhone Files picker accepts PDFs, Word documents, JPEG/PNG/HEIC images,
and text files such as TXT, Markdown, CSV, TSV, JSON, YAML, and XML. The browser
preview accepts Word and text files. The iPhone extracts selectable PDF text
and uses on-device text recognition for scanned PDF pages and images.

Users can review, edit, and remove each excerpt before starting. Setup accepts
five files of up to 10 MB each, with up to 2,800 characters per file and 4,000
characters across all attachments. PDF extraction considers up to eight pages.
Longer sources show an excerpt label. Attachments share the existing model
context budget with the brief and notes.

Practice sends filenames and reviewed excerpts as reference material for the
opening and later turns. The excerpts stay available through pause and resume
and are discarded when the conversation ends. Files are read in place. There
is no database migration. Existing transcript and recap settings govern the
conversation that follows.

TypeScript, ESLint, formatting, all 199 application tests, and all 14 browser
flows pass. The browser attachment flow covers unsupported files, importing,
editing, removing, and starting a conversation. The iOS Debug build and Hermes
bundle succeed. A standalone check using the extraction code and synthetic
fixtures verified selectable PDFs, scanned PDFs, and image text with Apple's
frameworks. The iPhone Files picker remains an on-device check. No simulator
was started, and the browser preview server and its port were cleared.

### Saved agent attachments

Open **Brief & notes → Attachments** to import, review, edit, or remove files
saved with an agent. Each agent can keep five attachments with up to 20,000
characters of extracted text per file. The importer uses the same file formats
as conversation setup. Saving files keeps the reviewed text and filename on
the device. SQLite version 17 adds a separate attachment field to each agent.

In a conversation with that agent, the connected model can see the filenames
and request up to two passages by topic or character offset using
`read_agent_attachment`. Only the requested passages are shared as tool
results. Removed files are unavailable in future conversations. The read tool
requires a model with Chat Completions function calling.

**Add attachment** in conversation setup remains available for files relevant
to one session.

TypeScript, ESLint, formatting, 251 application tests, and 21 browser flows
passed. Tests cover migration from version 16, restart, removal, isolation
between agents, on-demand passage reads, and session-only attachments. Web
and iOS/Hermes bundles exported. Tool calls were verified with fixtures.

### Save context from a conversation

Say “Remember that…” to save an existing fact, or ask the agent to create
something and save it for next time. For example, “Create a short checklist
and save it for next time.” The connected model uses the `save_context` tool
on explicit requests. Dialent confirms a successful local write aloud and can
reuse the note within the conversation and in later conversations with that
agent. The tool requires Chat Completions function calling support.

Each agent can keep six context items. A written note can contain up to 500
characters. An imported source block can contain up to 1,200 characters. They are
saved independently of the transcript preference and appear with their source
conversation in **What it remembers**. Removing a note, deleting its source
conversation, resetting memory, or repurposing the agent clears it from future
context. Practice includes the notes that fit the model request budget. The app
uses the existing local session records.

TypeScript, ESLint, formatting, all 208 application tests, and all 14 browser
flows pass. A focused browser run verified the memory-screen hint. Fixture
tests cover streamed and JSON tool calls, invalid responses, local confirmation,
restart, agent isolation, and removal. Web and iOS/Hermes bundles export.
Provider verification used fixtures. No simulator was started.

### Import web source excerpts

Ask “Search for Roman amphitheatres and save the relevant sections” during
practice. You can also say “Save those search results” after a lookup in the
same conversation. Firecrawl retrieves Markdown sections on a combined request.
OpenRouter imports original excerpts from its search citation metadata. A
hosted reply that supplies links alone provides no text to import.

Dialent sends a bounded set of excerpt previews and IDs to the model for
selection. The app copies up to three selected blocks and their source links
into the agent’s existing context in one local write. The model returns IDs
for this step. The app keeps the latest available search excerpts in memory
for the current conversation so a follow-up save can reuse them. Saved
blocks count toward the agent’s existing six-item limit and are available
under **What it remembers**. [OpenRouter web search](https://openrouter.ai/docs/guides/features/server-tools/web-search)

### Remove response character caps

On November 27, 2026, the remaining total response character caps were removed
from agent creation, AI edits, recaps, and connection tests. Spoken replies were
already uncapped. The provider and response collector no longer accept a
character-limit option. Agent creation and AI edits now request 16,384 output
tokens, and the adapter and local usage ledger accept that limit. Other output
token limits, input budgets, structured-field validation, and the transport's
512 KiB response-body guard remain in place.

TypeScript, ESLint, formatting, and all 234 application tests pass. Regression
fixtures cover JSON and streaming replies over the former caps for every request
purpose, valid long draft/edit/recap JSON, and persistence of the larger token
limit. No real endpoint requests were made. The iPhone was unavailable, so no
device installation was performed. No simulator or development server was started.

### Practice visuals

In live Practice, ask the partner to draw a sketch, compare values in a bar
chart, or plot a line chart. A valid visual appears beside the narration. It
stays on screen for follow-up requests such as “highlight B” and is replaced
when the partner supplies a new visual. Each visual belongs to the active
conversation and is held in memory. Saved transcripts keep the spoken words.

The configured endpoint returns narration and an optional bounded JSON visual
in the same reply. Dialent validates the visual with Zod and sends the narration
to speech playback. Invalid or truncated visual data leaves the narration
available. Rough.js draws the sketch strokes, D3 supplies chart scales, and
`react-native-svg` renders both on-device. Charts label illustrative values and
visuals include a screen-reader description. The web preview uses authored
examples for all three visual types.

TypeScript, ESLint, formatting, all 241 application tests, and all 17 Chromium
flows pass. Integration coverage includes JSON and streaming replies, malformed
visuals, and spoken follow-up revisions. The browser checks render all three
types at 320 px, exercise light and dark appearances, and check that the End
control stays within the viewport. Web and iOS/Hermes bundles export.

A Release fixture build ran on an iPhone 18 Pro simulator (iOS 27.2). All
three visuals rendered beside the reply, and the native Apple speech bridge
reported playback completion for each. The checks used synthetic input and
provider responses. At verification time the physical iPhone was unavailable.
The test app was removed, the simulator was shut down, and the preview server
processes and port were verified clear.

### Paths

[Section 5 of the design canvas](../design/redesign/Dialent%20Redesign.dc.html#t5)
extends the existing New agent flow. AI-guided creation can suggest a path
when one goal benefits from several distinct stages. The single-agent choice
remains beside it. Review allows editing and reordering the modules and
skipping optional refreshers. A saved review can be resumed from home.

Each module has its own agent, brief, conversations, notes, and memory. A path
takes one row under **Your agents**, and its next module can take the home hero.
Modules can be opened in any order. The recap offers **Move on** or **One more
talk on this first**. Progress changes when the user acts. Skips count toward
the progress total and stay visible as skipped.

Practice can carry bounded points and open questions from earlier modules'
recaps. The module screen links to the recap source. Removing a source or
resetting its memory drops that context from later practice. Raw transcripts,
saved notes, and preferences keep their existing agent scope. Creation notes
are saved to the first module. **Change the path** accepts spoken or typed
input and displays only the modules and fields affected before applying.

SQLite v16 stores path and module progress locally. Creating a path and its
module agents commits in one transaction. The migration adds the path table
and preserves the existing library and endpoint metadata.

TypeScript, ESLint, formatting, 238 application tests, and all 17 browser
flows pass. The Paths checks cover the single-agent option, draft resume,
reordering and skipping, recap handoff, review of proposed changes, migration
rollback, and earlier-module memory removal. Twelve phone-size screenshots in
light and dark are saved under `dist/paths-verification/`. The web and iOS/Hermes
bundles export. Provider checks used fixtures. No simulator was started, and
the preview server and its port were cleared.

### Cloud speech providers

Recognition and Voice settings each offer personal OpenRouter model selection
with one shared key in the device keychain. The voice screen also offers the
selected model’s voices. Soniox recognition and ElevenLabs voice remain
available with personal keys. Dialent credits use OpenRouter for recognition
and voice, with configurable hosted models.

On the merge candidate, 261 application tests, 21 browser tests, Go race
checks, and the iOS and web exports passed. Live hosted and physical iPhone
audio checks remain pending.

### Integrated iPhone build 6

On December 3, build 6 combined the merged Paths, Practice visuals and
background conversations with the local saved-attachment, Credits & providers,
and recap changes. TypeScript, ESLint, formatting, 257 app tests, 21 browser
flows, and the Go race tests passed. The native Debug build includes an embedded
Hermes bundle.

The signed USB upgrade installed over build 4 with its original app and
Keychain identity. Xcode launched the app process, and the existing schema 15
library passed its integrity check with saved endpoint metadata present. Loading
the embedded bundle exercises the on-device migration to schema 17. The managed
service URL, RevenueCat sandbox configuration and Apple sign-in capability are
required for account and purchase testing. Temporary preview processes and
ports were cleared, and no simulator was booted.

### Apple sandbox setup

On December 4, the Eria Studios team registered `com.eriastudios.dialent`
with Sign in with Apple and set it on the existing Dialent iOS draft in App
Store Connect. The Paid Apps Agreement is active, and the team has an existing
sandbox tester. Build 7 still uses the previous `app.repartee.mobile` identity.
Builds with the new identifier start in a separate app container.

The draft consumable `app.repartee.credits.100` adds 100 credits at a $0.99 U.S.
base price. The draft one-month subscription `app.repartee.credits.monthly`
adds 500 credits per purchase or renewal at a $4.99 U.S. base price. The
RevenueCat project uses the new bundle ID, validated Apple's In-App Purchase
key, and keeps restored purchases with the original app user ID. Its catalog
contains both Apple products. The sandbox-only RevenueCat webhook test returned
HTTP 200 from the temporary HTTPS backend.

Build 8 was installed and launched on an iPhone 17 Pro simulator running iOS
26.4. Its embedded JavaScript bundle contains the sandbox HTTPS endpoint and
the public RevenueCat SDK key. The simulator was shut down after verification.
Live Apple sign-in and a purchase that grants credits still need to be tested.

### Coolify backend deployment

Dialent runs in separate Coolify sandbox and production stacks. Each stack uses
its own PostgreSQL 17 volume and RevenueCat environment filter. The HTTPS
health check makes a PostgreSQL connection check. Both API origins returned
HTTP 204 and served the expected credit products. Unauthenticated credit and
webhook requests returned HTTP 401. See [Coolify deployment](../backend/README.md#coolify).

On 4 December, the paired iPhone's Dialent build 7 contained both features.
Practice sent an instruction to avoid charts alongside its visual instructions.
Drafting discarded valid path proposals that included a follow-up question or
explicitly marked modules as unskipped. Build 8 resolves those cases and supports
chart highlights. It was signed, installed in place, and launched on the paired
iPhone. The local library file metadata and signing entitlements matched build 7.
All 248 application tests and 20 browser flows passed in this worktree, and 258
application tests passed in the integrated device source. Provider responses
used fixtures. A live conversation with the saved provider remains to be checked.

### Worktree integration

The integrated source includes the PostgreSQL deployment, on-device Phonon
voice selection, attachment and draft fixes, visual updates, and the OpenRouter
speech providers. Type checking, lint, formatting, 267 application tests, 21
browser tests, SQLite and PostgreSQL race tests, iOS Swift type checking, and
both bundle exports passed.

### Practice playback and paths from saved agents

Practice follows the measured line at the current playback offset. Scrolling
manually pauses following until the user taps **Follow speech**. The last
reply stays in place while Practice waits for the user to speak. Apple supplies
word positions, Phonon reports completed sentences, and cloud voice estimates
position from elapsed playback.

Practice opens by framing the topic and offering a concrete starting point.
The prompt leaves room for a complete thought and uses questions when they
help clarify something or advance the exercise. Existing agents pick up the
new guidance when they enter Practice.

**Build a path** appears on standalone agent pages. The connected model
suggests follow-on modules even when creation never offered a path. The user
reviews, edits, reorders, or skips optional suggestions before saving. The
existing agent becomes the first module and retains its conversations, notes,
and attachments.

Type checking, lint, formatting, 267 application tests, 22 browser flows, and
the iOS and web exports passed. The path checks cover review and local
persistence, including retaining the original agent ID, history, and
attachments. Live speech tracking on a physical iPhone remains to be verified.

### In-conversation transcript and text size

Practice shows the conversation in one chronological scroll. A spoken or
dictated turn keeps the same place and typography when it finishes, and
visuals stay beside the replies that introduced them. Manual scrolling still
pauses speech following. **Text size** in the header adjusts all conversation
text immediately, including earlier turns, while Practice continues.

Type checking, lint, formatting, 267 application tests, 23 browser flows,
and the iOS and web exports passed. The narrow-screen browser check covers
consistent turn size, live resizing and scrolling back through the transcript.

### Practice recovery and managed account deletion

Paused Practice can open the relevant connection, credit, sign-in, or microphone
settings directly. **Retry reply** uses the finalized turn already in the
conversation. If speech playback failed before any audio started, it retries
the existing reply text without another model request. Retry preserves the
session’s original endpoint and model. Recovery keeps audio paused until the
user explicitly continues.

**Settings → Credits & providers → Delete Dialent account** confirms with Sign in
with Apple. Dialent revokes the Apple authorization, requests RevenueCat customer
deletion where configured, and removes the account, sessions, and credit ledger.
The iPhone retains the local library and personal provider keys. Subscription
renewals remain under Apple’s subscription settings. See [backend setup](../backend/README.md#managed-account-deletion).

Type checking, lint, formatting, 268 app tests, 23 browser flows, web and iOS
bundle exports, and native Swift type checking passed. Go race tests passed on
SQLite and PostgreSQL, with mock Apple and billing responses. Verify recovery,
Apple authorization revocation, and billing on a signed iPhone with a disposable
sandbox account before rollout. No simulator was started. The browser preview
server and temporary PostgreSQL instance were stopped and their listeners cleared.

### Release credits and managed draft verification

- Verified StoreKit selects the configured sandbox or production origin before Apple sign-in. Session, purchase and managed-service tests cover the same origin throughout a request. The webhook tests confirm that a matching event grants credits once and that an event for the other environment cannot grant credits.
- A signed Release build was installed in place on a physical iPhone with the existing libraries available. Completing a refill in the Release build and checking a real purchase after publication remain release checks. See [Apple’s sandbox review guidance](https://developer.apple.com/help/app-review/before-submitting-for-review/configure-in-app-purchases).
- Managed draft validation turns missing source labels into suggestions and removes unsupported personal details before review. Captured Gemma replies and fresh synthetic requests produced usable briefs from a single model call. The app continues to validate explicit source references, edited fields and the final brief.

### TestFlight purchase disclosures

- Privacy & data and the subscription offer link to the published Dialent privacy policy and Apple's standard Terms of Use.
- Before opening the App Store purchase sheet, the subscription offer shows the App Store title, local price, billing period, credits per period, and automatic renewal. The refill stays available as a separate one-time purchase.
- Type checking, lint, 287 app tests and 28 browser flows passed. The browser test verifies that both links are reachable from Settings.

### iOS privacy purpose strings

- Apple flagged Photos API references in the Expo FileSystem framework bundled with build 19. The app uses the iOS Files picker for image attachments. The photo usage description explains how selected images can become reference material.
- A separate local network description explains the optional connection to a user's own AI server. The app still requires an HTTPS endpoint.
- The archive audit checks the photo, local network, microphone, and speech recognition purpose strings and the 15 bundled privacy manifests. Type checking, lint, and 287 app tests passed.

### iOS privacy manifests

- Dialent declares account IDs, purchase history, and credit usage linked to the account for app functionality. The manifest declares no tracking.
- iOS builds compile the Hermes version pinned by React Native and embed its privacy manifest before Xcode signs the framework. Install CMake for native iOS builds.
