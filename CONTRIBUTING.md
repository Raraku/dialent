# Contributing to Dialent

Small improvements to documentation, tests, accessibility and error recovery are welcome. Please read the [code of conduct](CODE_OF_CONDUCT.md). For a vulnerability, follow the [security policy](SECURITY.md) before opening an issue or pull request.

## Start a change

1. Search [open issues](https://github.com/raraku/dialent/issues). For a substantial change, describe the user problem and proposed behavior first.
2. Fork the repository, clone your fork and create a branch from the current default branch.
3. Use Node.js 24 and npm. Run `npm ci`, then `npm run web`. The preview uses sample data and needs no credentials. See the [README](README.md) for iPhone builds.
4. Keep the change focused. Include a regression test for a bug or a short reproduction if it requires a physical device.

## Project conventions

- Use the [current design](design/redesign/README.md) and update [implementation coverage](docs/redesign.md) when screens or behavior change. Earlier designs are historical.
- Keep routes focused on presentation. Put domain rules in `src/domain` and provider, storage and speech adapters in `src/services`. The browser preview uses disposable fixture state.
- Preserve existing local libraries and saved endpoint credentials. Test database migrations against older data. Keep transcript retention optional and avoid scoring the user.
- Use synthetic examples, fixtures and screenshots. Keep CI free of live accounts, provider calls and purchases. Run paid tests only with explicit authorization and a request limit.
- Use `npx expo install` for Expo-managed native dependencies, pin versions and commit the npm lockfile. Keep native configuration reproducible through Expo config and modules.
- Include source and license information for new assets. Contributions to the project are covered by its [MIT license](LICENSE).

## Verify your work

For client changes, run the following from the root.

```sh
npm run check
npm run export:ios
npx playwright install chromium
npm run test:e2e
```

The browser tests export the web app and use port 8131 on loopback. For speech, permission or native module changes, document the simulator or device checks you completed. Stop any simulator, Metro instance and test server you started. Preserve sessions that were already running.

For the optional backend, install Go 1.24 or newer, a C compiler and SQLite development headers. Tests use local fixtures. See [backend setup](backend/README.md) for PostgreSQL checks.

```sh
cd backend
go mod verify
go vet -tags 'libsqlite3 sqlite_omit_load_extension' ./...
go test -race -tags 'libsqlite3 sqlite_omit_load_extension' ./...
```

## Send a pull request

From the repository root, review your staged changes. Run `npm run check:public` for the file and template checks or [`npm run check:secrets`](SECURITY.md#keeping-credentials-out-of-git-and-app-bundles) for those checks plus Gitleaks. Describe the user-visible change, link related issues and list the checks you ran. State what still needs verification. For UI changes, share screenshots using sample data only.
