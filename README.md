# Dialent

An open-source Expo / React Native app for conversations that help you understand a subject, keep it fresh, or prepare to speak about it.

Start with a goal, shape a persistent agent, and return for multiple conversations. The iPhone app keeps its library on-device. It can use a personal OpenAI-compatible endpoint or Dialent’s managed AI models. User scoring is outside scope.

The [11 November redesign](docs/redesign.md) is the current screen and navigation specification; its full canvas and prototype are tracked in `design/redesign/`.

## Current implementation

The iOS build saves drafts, reviewed agents, practice history, and recaps locally. You can connect one OpenAI-compatible endpoint, ask for help drafting a brief, and practise with the saved agent in Build, Refresh, or Prepare. The browser preview uses authored sample data for navigation and layout.

To let agents look up current information during practice, open **Settings → AI connection → Firecrawl web search**, enter your Firecrawl API key, and enable search. Use a model that supports Chat Completions function calling. A model turn that can choose to search starts with a JSON completion. After a lookup, the answer uses the endpoint’s stream setting. Firecrawl receives the query, and your AI endpoint receives the result snippets. You can remove the Firecrawl key from the same screen. [Firecrawl Search API](https://docs.firecrawl.dev/api-reference/endpoint/search)

With a saved global OpenRouter connection (`https://openrouter.ai/api/v1`) and a model that supports tool calling, you can enable **OpenRouter web search and fetch** in **Settings → AI connection**. It uses your saved OpenRouter key and takes priority over Firecrawl for practice replies when both are enabled. OpenRouter uses Exa for search and its own fetch engine to read public pages. [OpenRouter web search](https://openrouter.ai/docs/guides/features/server-tools/web-search), [OpenRouter web fetch](https://openrouter.ai/docs/guides/features/server-tools/web-fetch)

During practice, ask “Search for Roman amphitheatres and save the relevant sections” or say “Save those search results” after a lookup. The model selects up to three source blocks by ID. Dialent saves their original text and links under **What it remembers**, even with transcripts off. Firecrawl can retrieve page sections for a combined search-and-save request. OpenRouter imports excerpts it returns in citations. [OpenRouter web search](https://openrouter.ai/docs/guides/features/server-tools/web-search)

Spoken practice defaults to on-device Apple recognition and playback. Choose OpenRouter in **Settings → Recognition** or **Settings → Voice** to use your key and select a model. Soniox recognition and ElevenLabs voice remain available with personal keys. Dialent credits use OpenRouter for both speech services. **Settings → Credits & providers** handles App Store subscriptions and refills through RevenueCat. See the [Go backend setup](backend/README.md). Transcript saving is optional. A saved recap can suggest the focus for your next conversation. See [simulator verification](docs/development.md#verification-evidence) and the [implementation plan](docs/mvp-plan.md) for the remaining feature and device checks.

## Run locally

Use Node 24 LTS (`.nvmrc`) and npm. Dependencies are pinned in `package-lock.json`.

```sh
npm ci
npm run web
```

The web preview is a development aid for navigation and layout. iPhone speech still requires a native development build and physical-device testing.

For a local iOS development build, install Xcode and CocoaPods, then:

```sh
npm run ios
```

For a connected iPhone with Developer Mode enabled:

```sh
npm run ios:device
```

Choose your signing team in the generated Xcode project if required, then rerun. The iOS bundle identifier is `com.eriastudios.dialent`. No cloud build, Expo account, or paid inference is needed for this fixture preview. See [development and verification](docs/development.md) for the verified simulator setup and remaining physical-device checks.

After installing a native development build, start Metro with:

```sh
npm start
```

The native `ios/` directory is generated from `app.json` and dependencies, and is ignored by Git. Make persistent native configuration changes through Expo config/plugins.

## Checks

```sh
npm run check
npm run export:ios
npm run export:web
npx playwright install chromium
npm run test:e2e
```

`check` runs TypeScript, ESLint, the domain/fixture tests, and formatting. Browser tests cover draft notes/resumption, setup/conversation/recap navigation, editing/review/cancel, transcript choices, and missing-agent recovery. They also check runtime console errors. iOS export checks the JS/Hermes bundle; it is not a signed native build or a device audio test.

Use `npm run format` to format source/configuration. `npm run clean` removes only disposable build/test outputs. Restarting the app resets preview data; Settings also offers Reset sample data. Existing product specification formatting is preserved separately from source formatting.

## Code map

| Path                    | Responsibility                                                    |
| ----------------------- | ----------------------------------------------------------------- |
| `backend/`              | Go account, credit, billing, and managed provider service.        |
| `src/app/`              | Expo Router routes and navigation.                                |
| `src/ui/`               | Theme and shared accessible UI primitives.                        |
| `src/features/`         | Reusable agent and conversation components.                       |
| `src/domain/`           | Runtime schemas, IDs, errors, events, and continuity rules.       |
| `src/services/ports.ts` | Repository, secret-store, text-generation, and speech interfaces. |
| `src/fixtures/`         | Authored sample agents/recaps and a cancellable mock stream.      |
| `src/preview/`          | Explicitly temporary in-memory state; no production persistence.  |
| `tests/`                | Domain, fixture-contract, and browser smoke checks.               |
| `docs/`                 | Product decisions, worked cases, design, and implementation plan. |

Keep private provider keys and server credentials out of the Expo environment, fixtures, and app config. The app stores personal keys in SecureStore. Expo’s example environment lists the optional public service origin and the RevenueCat public iOS SDK key.

See the [documentation index](docs/README.md), [contribution guide](CONTRIBUTING.md), and [security policy](SECURITY.md). Licensed under [MIT](LICENSE).
