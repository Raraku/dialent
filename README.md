# Repartee

An open-source Expo / React Native app for conversations that help you understand a subject, keep it fresh, or prepare to speak about it.

Start with a goal, shape a persistent agent, and return for multiple conversations. The MVP uses a single user-configured OpenAI-compatible endpoint and keeps app data on-device. User scoring is outside scope.

## Current implementation

Phase 3 provides a navigable foundation with synthetic fixtures: Agents, History, Settings, goal entry, an example brief, agent detail, session setup, a conversation preview, and recap screens. It includes light/dark UI controls, expandable agent briefs, reviewed brief-edit and notes sheets, approach/length selectors, transcript switches, conversation controls, runtime domain schemas, service contracts, and local checks.

The preview makes no AI requests, records no audio, and accepts no API keys. Its state lives in memory and resets on reload. SQLite, secure credential storage, actual goal discovery, speech, and model inference are later phases. Read the [component inventory](docs/components.md) for the implemented interactions and the [implementation plan](docs/mvp-plan.md) for phase status.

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

Choose your signing team in the generated Xcode project if required, then rerun. The provisional bundle identifier is `app.repartee.mobile`; change it before distribution if needed. No cloud build, Expo account, or paid inference is needed for this fixture preview. See [development and verification](docs/development.md) for the verified simulator setup and remaining physical-device checks.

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
| `src/app/`              | Expo Router routes and navigation.                                |
| `src/ui/`               | Theme and shared accessible UI primitives.                        |
| `src/features/`         | Reusable agent and conversation components.                       |
| `src/domain/`           | Runtime schemas, IDs, errors, events, and continuity rules.       |
| `src/services/ports.ts` | Repository, secret-store, text-generation, and speech interfaces. |
| `src/fixtures/`         | Authored sample agents/recaps and a cancellable mock stream.      |
| `src/preview/`          | Explicitly temporary in-memory state; no production persistence.  |
| `tests/`                | Domain, fixture-contract, and browser smoke checks.               |
| `docs/`                 | Product decisions, worked cases, design, and implementation plan. |

Do not put an API key in `.env`, an `EXPO_PUBLIC_*` variable, fixtures, or app config. The planned credential entry uses SecureStore at runtime. `.env.example` deliberately contains no secrets or required environment values.

See the [documentation index](docs/README.md), [contribution guide](CONTRIBUTING.md), and [security policy](SECURITY.md). Licensed under [MIT](LICENSE).
