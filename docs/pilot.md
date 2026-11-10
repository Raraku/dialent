# Private iOS pilot preparation

## Tester description

Repartee helps you get familiar with a subject, keep it fresh, or rehearse an upcoming conversation. Describe a goal, review the agent’s brief, and return to that agent for multiple spoken sessions. Use Build to explore, Refresh to recall, or Prepare to rehearse.

The pilot uses English on iPhone. Bring one OpenAI-compatible Chat Completions endpoint, a model ID, and a key if your provider requires one. Your provider applies its own usage limits and charges.

## Privacy and data controls

Open **Settings → Privacy and data** to read these data controls in the iPhone app.

Repartee has no account or hosted library. It keeps agent briefs, goals, reference notes, drafts, session history, recaps, and conversation memory on your iPhone. The API key stays in the iOS Keychain. Repartee’s spoken practice uses on-device recognition and playback. Microphone audio is processed during your turn without an audio archive.

When you request AI help, Repartee sends the text needed for that request directly to your configured provider. It can include your goal, brief, selected reference notes, recent turns, or relevant conversation memory. The connection test sends a sample prompt. Your provider controls its handling and retention of text already sent. Review its policy and account settings before using private material.

In **Settings → Manage AI connection**, review the saved destination and select **Allow sending my text** to enable draft help, practice, and recaps. **Stop sharing text** cancels active work and turns off future sharing while keeping your saved connection. Changing the endpoint requires a new approval.

Full transcript saving is off by default. Setup transcripts saved by choice are removed when the draft is activated, discarded, or expires. Inactive drafts expire after 30 days. If you opt in before practice, finalized turns stay with that session until removed. When saving is off, practice turns are held temporarily for the conversation and immediate recap. The recap and session history can still stay saved.

- Open a conversation’s recap to delete its transcript or session. Use the agent’s detail screen to delete the agent and its conversations.
- Open **Settings → Manage AI connection** to disconnect the endpoint and remove the local key. Revoke the key with your provider if you need to end its use elsewhere.
- Open **Settings → Delete all local data** to remove the library, diagnostics, connection, and revisit schedules from the iPhone. Ask your provider about data it already received.
- Open **Settings → AI usage and diagnostics** to view or clear local request history. It shows timings, outcomes, and token counts when reported. Optional iOS revisit alerts use generic text.

## Pilot feedback

Use TestFlight’s beta feedback when available, or contact the person who invited you. Include the build number, iPhone model, iOS version, and steps that led to the problem. Remove keys, goals, notes, conversation text, and other private material before sharing diagnostics or screenshots.

## Distribution preparation

For a local install, use Xcode and the existing developer team configuration. Apple lists on-device Xcode testing under its free account and TestFlight under its paid Developer Program. The published membership fee is US$99 per year, or local pricing where available. Verify the applicable charge before enrolling. [Apple Developer Program](https://developer.apple.com/programs/)

Before a TestFlight pilot, supply the feedback address, beta description, and testing instructions. External testing also needs beta review information and Apple approval for the first build. Send testers the supported iPhone and iOS range once physical verification establishes it. [TestFlight](https://developer.apple.com/testflight/)

The publisher still needs to select a monitored support contact, confirm the distribution team and registered bundle ID, and choose where to publish the privacy policy. For App Store submission, Apple requires an accessible privacy policy link in the app and in App Store Connect, plus accurate privacy disclosures. Apple also requires clear disclosure of personal data sent to third-party AI and explicit permission before sending it. Verify that flow in the distribution build before submission. [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/#privacy), [App Privacy Details](https://developer.apple.com/app-store/app-privacy-details/)

## Source and assets

The project source uses MIT. The app bundles the project license and the typeface and icon notices in Settings. The supplied design exports and the two images derived from their references still need a publication rights check. [Project license](../LICENSE), [Editorial asset notes](../assets/editorial/README.md), [Icon notices](../assets/licenses/README.md)
