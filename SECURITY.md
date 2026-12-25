# Security policy

## Report a vulnerability privately

Use [GitHub private vulnerability reporting](https://github.com/raraku/dialent/security/advisories/new) if the form is available. Otherwise email [support@dialent.app](mailto:support@dialent.app) with the subject **Dialent security**. In the first email, describe the affected feature and ask for a private channel for details.

Include the version or commit, affected platform, impact, and reproduction steps using synthetic data. Never send credentials, receipts, personal conversations, recordings, database files or unredacted logs. Please keep details out of public issues and pull requests until a fix is available.

For a leaked key, **revoke or rotate it with the provider immediately**. Removing it in a later commit leaves earlier copies accessible. Tell the maintainer which provider and where the exposure occurred without including the value.

## Scope

Report problems with the iOS app, browser preview, native modules, managed Go service or build tooling. During development, fixes target the default branch. Include your build identifier for reports about a distributed version.

- The browser preview uses sample content. On iPhone, the library lives locally and personal provider keys use the Keychain.
- Selected providers can receive text, attachment excerpts, queries or audio. The optional managed service handles sign-in, credits, purchases and provider requests. See [providers and data sharing](docs/providers.md).
- Use only accounts, devices and test infrastructure you control. Avoid live provider charges, real purchases and other people's data during testing.

## Keeping credentials out of Git and app bundles

No environment file is needed to run the browser preview, export the app or run the standard tests.

| Location                                            | What belongs there                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------- |
| Root `.env` (ignored)                               | Optional public HTTPS service origin and public RevenueCat iOS SDK key    |
| `backend/.env` (ignored) or a server secret manager | Database credentials, signing material, provider keys and webhook secrets |
| iPhone Settings                                     | Personal AI, speech and search credentials                                |
| Tracked examples                                    | Empty credentials and safe development defaults                           |

Expo embeds referenced `EXPO_PUBLIC_*` values in the app. Anyone with a build can read them. [Expo environment variables](https://docs.expo.dev/guides/environment-variables/). Use only a [public SDK key from RevenueCat](https://www.revenuecat.com/docs/projects/authentication) on the client.

Before pushing, stage your intended changes, review them locally and run these checks with [Gitleaks](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1) on your PATH.

```sh
git status --short
git diff --cached --stat
npm run check:secrets
```

The check reads the index, scans staged changes and inspects the full history of local refs. Use a full clone. Untracked files and remote-only history are outside this check. Keep findings private. For a verified false positive, document the exact fingerprint in `.gitleaksignore`. Avoid excluding whole files, folders or rules.

See [maintainer checks](docs/publishing.md) for GitHub settings and release verification.
