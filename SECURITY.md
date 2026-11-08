# Security

This is an early development project. The current preview uses synthetic fixtures, has no network inference or recording, accepts no credentials, and resets in-memory state on reload.

Do not include API keys, personal conversations, notes, or signing material in public issues, logs, screenshots, or pull requests. If a credential was exposed, revoke/rotate it with the provider and remove it from local/shared material.

For a vulnerability involving credential exposure or private content, use the repository's private vulnerability reporting channel when available. Otherwise contact the repository owner privately before sharing reproduction details. No dedicated security email or response-time guarantee has been established yet.

The planned production boundaries are documented in [technical architecture](docs/technical.md): a single origin-bound endpoint key in SecureStore, on-device structured content, optional full transcripts, content-free diagnostics, and deletion that invalidates pending results. Implementations of those controls remain later phase work; the fixture preview must not imply they are already operational.
