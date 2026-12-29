<p align="center">
  <img src="assets/branding/icon.png" width="88" alt="" />
</p>

<h1 align="center">Dialent</h1>

<p align="center">
  Learn a subject, revisit it, or rehearse a conversation out loud on iPhone.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="CONTRIBUTING.md">Contribute</a> ·
  <a href="SUPPORT.md">Support</a> ·
  <a href="LICENSE">MIT license</a>
</p>

<p align="center">
  <img src="docs/images/home.png" width="30%" alt="Home with a database topic due for a revisit and a saved draft" />
  <img src="docs/images/practice.png" width="30%" alt="A practice partner asks about the tradeoff between faster queries and slower writes" />
  <img src="docs/images/recap.png" width="30%" alt="A recap with key points and a follow-up question" />
</p>

<p align="center"><sub>Home, Practice and Recap in the web preview, using sample data.</sub></p>

Start with a goal like “I need to explain database indexes to my team.” Review the brief for your practice partner, add a reference if you have one, and choose how to practise.

- **Build** works through a new idea with you.
- **Refresh** returns to something you learned earlier.
- **Prepare** rehearses a specific situation and the questions you might face.

After the conversation, review the recap, decide what to remember and schedule a revisit. You can also group related topics into a learning path. Dialent doesn't score you.

## Quick start

Use Node.js 24 (see [`.nvmrc`](.nvmrc)) and npm. The browser preview needs no account, API key, environment file or backend.

```sh
git clone https://github.com/raraku/dialent.git
cd dialent
npm ci
npm run web
```

Open **Index tradeoffs** and choose **Start** to try a sample conversation. The preview uses scripted replies and in-memory data. Reloading resets your changes. Live speech and persistent storage require the iOS app.

## Run on iPhone

Install Xcode and CocoaPods on macOS. Build the native development client for a simulator or a connected iPhone.

```sh
npm run ios          # Simulator
npm run ios:device   # Connected iPhone with Developer Mode enabled
```

For a device build, select your signing team and an available bundle identifier. The project's identifier is `com.eriastudios.dialent`. Keep changes in Expo configuration or the local modules because Expo generates `ios/`. After installing the client, use `npm start` to restart Metro. Test microphone, playback and audio routing on a physical phone.

## Connections and privacy

- **Your own provider** — connect an OpenAI-compatible model in Settings. You can use this route without a Dialent account. Provider fees may apply.
- **Dialent Cloud** — buy and spend credits as a guest on iPhone. Sign in with Apple to combine the remaining balance with your account and access it across devices.
- **Self-hosting** — the [included Go server](backend/README.md) supports Apple sign-in, billing and AI requests. It runs independently of the hosted service. See the [client compatibility notes](docs/providers.md#hosted-and-self-hosted-services).
- **Voice and search** — Apple speech is the default. You can choose online speech providers or enable web search. See [providers and data sharing](docs/providers.md).

The iPhone stores your library locally in SQLite and personal keys in the Keychain. Saving transcripts is optional. Requests to a selected service can include conversation text, reference excerpts or audio. Review the [privacy policy](https://dialent.app/privacy) before using sensitive material.

Leave [`.env.example`](.env.example) blank in Git. Only the optional service origin and the **public** RevenueCat iOS SDK key belong in the Expo environment. Keep server credentials separate. See [security and secret checks](SECURITY.md).

## Development

| Command                 | What it checks                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| `npm run check`         | TypeScript, ESLint, Vitest and formatting                                                                    |
| `npm run export:ios`    | iOS JavaScript and Hermes bundle                                                                             |
| `npm run export:web`    | Static web preview                                                                                           |
| `npm run test:e2e`      | Exports the preview and runs Chromium tests. Install with `npx playwright install chromium` first.           |
| `npm run check:public`  | Staged file paths, configuration templates and public Expo settings                                          |
| `npm run check:secrets` | Public file checks plus Git history and staged changes with [Gitleaks](https://github.com/gitleaks/gitleaks) |

See the [development guide](docs/development.md) for native checks and the [contributing guide](CONTRIBUTING.md) for Go tests and pull requests.

| Directory                                                                  | Contents                                           |
| -------------------------------------------------------------------------- | -------------------------------------------------- |
| [src/app](src/app), [src/features](src/features), [src/ui](src/ui)         | Expo Router screens, features and shared controls  |
| [src/domain](src/domain), [src/services](src/services)                     | Domain rules, storage, speech and AI integrations  |
| [src/fixtures](src/fixtures), [src/preview](src/preview)                   | Sample content and browser state                   |
| [modules](modules), [backend](backend)                                     | Native iOS modules and the optional Go service     |
| [tests](tests), [docs](docs/README.md), [design/redesign](design/redesign) | Tests, documentation and current design references |

## Community and license

Read the [code of conduct](CODE_OF_CONDUCT.md) and [changelog](CHANGELOG.md). [Report a bug or suggest a feature](https://github.com/raraku/dialent/issues/new/choose). Please [report vulnerabilities privately](SECURITY.md).

Dialent uses the [MIT license](LICENSE). Bundled [fonts](assets/editorial/README.md) and [icons](assets/licenses/README.md) have their own notices. On iPhone, see **Settings → Open-source licenses**.
