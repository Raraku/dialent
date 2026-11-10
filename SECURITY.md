# Security

The browser preview uses synthetic fixtures and in-memory state. The native iPhone app stores its library on-device, keeps the endpoint key in the iOS Keychain, and sends AI requests directly to the configured endpoint. See [privacy and data controls](docs/pilot.md#privacy-and-data-controls).

Do not include API keys, personal conversations, notes, or signing material in public issues, logs, screenshots, or pull requests. If a credential was exposed, revoke/rotate it with the provider and remove it from local/shared material.

For a vulnerability involving credential exposure or private content, use the repository's private vulnerability reporting channel when available. Otherwise contact the repository owner privately before sharing reproduction details. No dedicated security email or response-time guarantee has been established yet.

The [technical architecture](docs/technical.md) describes origin-bound credentials, optional transcripts, local diagnostics, and cancellation on deletion. [Simulator verification](docs/development.md#verification-evidence) records the checks performed against those controls.
