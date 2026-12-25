# Maintainer checklist

The intended upstream is [raraku/dialent](https://github.com/raraku/dialent). This checklist covers source publication. App Store distribution has separate [device checks](redesign.md).

## Before making source public

- Review the branch, tags and commit author details that will become public. Check design files, screenshots, planning documents and pricing examples for material you intend to publish. Confirm third-party notices accompany redistributed assets.
- Use a full checkout and inspect `git status --short`, `git branch --all`, `git tag` and `git remote -v` locally. Share only the intended branch and reviewed tags. Avoid a mirror push.
- Stage the intended files. Run [the secret checks](../SECURITY.md#keeping-credentials-out-of-git-and-app-bundles) before the first push. Stop and rotate any exposed credentials. Check the final commit again.
- Verify the [quick start](../README.md#quick-start) in a clean checkout without local environment files. Run the [client and Go checks](../CONTRIBUTING.md#verify-your-work). Confirm that support and private reporting channels reach a maintainer.

## GitHub settings

- Set the default branch to `main` so the links in issue forms and the site resolve. Enable Issues. Set the website to [dialent.app](https://dialent.app).
- Enable [private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository). Confirm that the form opens from [SECURITY.md](../SECURITY.md).
- Verify secret scanning and [push protection](https://docs.github.com/en/code-security/concepts/secret-security/push-protection). Enable Dependabot alerts and security updates. Routine version updates are configured in [dependabot.yml](../.github/dependabot.yml).
- Keep the default workflow token read-only and keep production credentials out of pull request jobs. Review changes to workflows, dependencies, secret checks and exceptions carefully.
- After the first successful workflow run, protect the default branch against deletion and force pushes. Require pull requests with the **Public files and history**, **App and web preview** and **Go service** checks.

## Before a release

Check the [changelog](../CHANGELOG.md), confirm the version and build number in the app config, and verify the signed build with the intended public service origin and public iOS SDK key. Test purchases in a separate sandbox. Keep signing keys, user data and deployment configuration out of public release assets.
