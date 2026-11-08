# Contributing

Use Node 24 LTS and npm, install with `npm ci`, and follow the local commands in [README](README.md). Commit the lockfile with dependency changes; use `npx expo install` for Expo-managed native dependencies, then pin the resolved versions. Do not add a second package-manager lockfile.

Keep routes focused on presentation. Domain rules and schemas belong in `src/domain`; native speech, inference, and storage use the service interfaces. The Phase 3 preview provider is temporary fixture state and must not become the production data store.

Use synthetic content in tests and examples. Never commit credentials, real conversations, personal notes, signing files, or user data. Do not add live inference to CI. A paid/live test requires a deliberately selected user-owned connection and bounded request count.

Run `npm run check` and the affected build/flow checks before submitting changes. Add meaningful tests for domain/privacy boundaries and failure behavior; avoid tests that merely duplicate a component's markup. Browser tests validate the fixture UI and do not replace iPhone/native audio checks.

Keep the product specifications and task status accurate when behavior changes. Mark implementation complete only with evidence. Preserve the no-scoring rule and reviewed-agent-purpose boundary. Phase work should not silently introduce hosted accounts, another inference provider, or raw transcript retention.

Generated `ios/`, `android/`, `.expo/`, build outputs, and local environment files are ignored. Prefer Expo config/plugins for reproducible native changes. Source publication, distribution, signing, and release work are separate from a local scaffold.
