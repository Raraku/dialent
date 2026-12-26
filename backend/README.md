# Dialent managed services

The Go service owns the credit balance and sends managed chat, recognition, and voice requests to OpenRouter. The iPhone app keeps its library, saved AI endpoint and personal speech keys. People can use their own AI endpoint, their own speech keys, and Apple speech without a Dialent account. Choose a speech provider from **Settings → Recognition** or **Settings → Voice**. Open **Settings → Credits & providers** for balances, purchases, and managed AI models.

## Start the backend

Use Go 1.24 or newer. Set `DATABASE_URL` for PostgreSQL. The backend creates its
ledger tables on startup using the configured database role. Local SQLite
development uses `DATABASE_PATH`, a C compiler, and the platform SQLite library.
Use a separate database and webhook for sandbox billing.

```sh
cd backend
cp .env.example .env
# Set AUTH_SECRET and OPENROUTER_API_KEY before starting.
set -a
. ./.env
set +a
go run -tags 'libsqlite3 sqlite_omit_load_extension' .
```

Generate `AUTH_SECRET` and `REVENUECAT_WEBHOOK_SECRET` independently with a command such as `openssl rand -hex 32`. Put the service behind HTTPS for the iOS build and RevenueCat. Configure the proxy to allow audio request bodies up to 9 MB, forward event streams without buffering, and rate-limit public requests. Use `GET /healthz` for a health check and `GET /v1/catalog` to inspect the current model and product configuration. The managed catalog offers OpenRouter services when `OPENROUTER_API_KEY` is set.

Set the root Expo `EXPO_PUBLIC_DIALENT_URL` to the HTTPS origin and `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` to the RevenueCat public iOS SDK key. Enable the Sign in with Apple capability for the bundle identifier, match `APPLE_CLIENT_ID` to that identifier, and build the native iPhone app. The app requests one-time Apple sign-in challenges and uses an opaque server account ID with RevenueCat. Sign in with the same Apple account on another device to access the same balance.

For App Store builds, configure `EXPO_PUBLIC_DIALENT_URL` as the production origin and `EXPO_PUBLIC_DIALENT_SANDBOX_URL` as the sandbox origin. The official production origin defaults to `https://api-dev.dialent.app` for sandbox if the second variable is omitted. Dialent uses the verified StoreKit app transaction to choose its backend before account sign-in. TestFlight and App Review purchases use the sandbox account and credits. App Store customers use production. Configure a separate RevenueCat webhook for each environment. Local deployments can still configure one origin. [Apple’s sandbox review guidance](https://developer.apple.com/help/app-review/before-submitting-for-review/configure-in-app-purchases)

## Coolify

The following origins belong to Dialent. Use separate origins for your deployments.

| Environment | API origin                    | `REVENUECAT_ENVIRONMENT` |
| ----------- | ----------------------------- | ------------------------ |
| Sandbox     | `https://api-dev.dialent.app` | `SANDBOX`                |
| Production  | `https://api.dialent.app`     | `PRODUCTION`             |

Each stack has its own PostgreSQL 17 container, persistent `postgres-data` volume,
database password, and application and webhook secrets. Route the HTTPS domain
to the API service with port `8080` in Coolify. PostgreSQL is available to its
API on the stack network.

For a Git-backed resource, select the repository's [Compose file](../compose.yaml)
in Coolify. Create a separate resource in each environment. Set
`DIALENT_IMAGE_TAG` to that environment's name, set its RevenueCat environment,
and use separate random values for `POSTGRES_PASSWORD` and `AUTH_SECRET`.
For **Docker Compose Empty**, generate an inline definition from the repository
root. Substitute your own RevenueCat app ID and use domains you control.

```sh
python3 backend/coolify-compose.py sandbox --revenuecat-app-id YOUR_APP_ID
python3 backend/coolify-compose.py production --revenuecat-app-id YOUR_APP_ID
```

Use **Edit Compose File** on the existing stack to apply the regenerated
definition and keep its volume and generated secrets. The public App Store app
can use the same RevenueCat app ID in both environments.

In each Coolify stack, open **Configuration → Environment Variables**. Enter
the provider keys in the existing rows and click **Update** on each row.

| Variable               | Managed feature                            |
| ---------------------- | ------------------------------------------ |
| `OPENROUTER_API_KEY`   | AI conversations, recaps, and speech       |
| `OPENROUTER_STT_MODEL` | Optional hosted recognition model          |
| `OPENROUTER_TTS_MODEL` | Optional hosted voice model supporting MP3 |
| `OPENROUTER_TTS_VOICE` | Optional voice ID matching that model      |

Restart the stack to load the saved keys. For RevenueCat, use the generated
`SERVICE_PASSWORD_64_WEBHOOK` from that stack as the bearer token for its
webhook. Match the RevenueCat environment filter to the stack.

Check `/healthz` for HTTP 204 over HTTPS and `/v1/catalog` for configured models
and products. Back up each PostgreSQL volume before schema changes, using the
database's **Backups** page in Coolify.

## App Store and RevenueCat

1. Create an auto-renewable subscription and one or more consumable refill products in App Store Connect. Import them into the App Store app in RevenueCat.
2. Set `REVENUECAT_PRODUCTS` to an array of exact product IDs and their credit amounts. The following amounts and IDs are examples. The app reads the storefront’s current prices.

   ```sh
   REVENUECAT_PRODUCTS='[
     {"id":"app.repartee.credits.monthly","kind":"subscription","credits":500},
     {"id":"app.repartee.credits.100","kind":"refill","credits":100}
   ]'
   ```

3. Set `REVENUECAT_APP_ID` to the RevenueCat dashboard’s App ID. Choose **Keep with original App User ID** under RevenueCat restore behavior. Sign-in is required for every purchase, and the server uses that account to fulfill and restore credits. Keep retired IDs in the webhook catalog while they can still generate renewal or refund events. Leave subscription Family Sharing off. [RevenueCat restore behavior](https://www.revenuecat.com/docs/projects/restore-behavior)
4. Configure a webhook at `https://<service-origin>/v1/webhooks/revenuecat` with Authorization value `Bearer <REVENUECAT_WEBHOOK_SECRET>`. Select the matching environment. Delivery of a validated purchase or renewal creates the credit grant. A refund revokes the unused credits from that purchase, and a refund reversal restores what remained. Turning off auto-renewal does not affect the balance. Grants are idempotent by event and App Store transaction. [RevenueCat webhooks](https://www.revenuecat.com/docs/integrations/webhooks)
5. On a signed iPhone build with a sandbox tester, sign in, buy a refill, start a subscription, check the RevenueCat delivery log, and refresh the credit balance. Try Restore purchases after signing in on another device. Verify a renewal and a refund. Use separate sandbox and production deployments and set `REVENUECAT_ENVIRONMENT=PRODUCTION` for production.

### Managed account deletion

In **Settings → Credits & providers → Delete Dialent account**, the user confirms with a fresh Sign in with Apple authorization. The API matches the Apple identity to the requested account, exchanges the authorization code, revokes the Apple token, and requests RevenueCat customer deletion when billing is configured. Dialent deletes the account, sessions, and account-linked credit and purchase records. It retains only an unlinked hash of each deleted purchase transaction for webhook deduplication. On-device libraries and personal provider credentials stay on the iPhone. Users manage subscription renewals through the App Store.

Configure `APPLE_TEAM_ID`, `APPLE_KEY_ID`, and `APPLE_PRIVATE_KEY_BASE64` in each backend that offers account deletion. Use the Apple team ID, the ID of a Sign in with Apple key associated with `APPLE_CLIENT_ID`, and the base64-encoded contents of that key's `.p8` file. On billing-enabled deployments, set `REVENUECAT_SECRET_API_KEY` to a RevenueCat v1 secret key for customer deletion. Keep these values in the server environment. Verify the flow on a signed physical iPhone with a disposable sandbox account before production rollout. [Apple token revocation](https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens), [RevenueCat Delete Customer](https://www.revenuecat.com/docs/api-v1/customers#delete-customer)

## Credits

Subscription purchases and renewals add credits. Refills are consumable App Store products. Unspent credits carry over, including after cancellation. Starter credits are optional and default to zero. Spending draws from starter, subscription, then refill credits.

| Managed service     | Default rate                                     |
| ------------------- | ------------------------------------------------ |
| Claude Haiku 4.5    | 3 credits per model request                      |
| Gemma 4 31B         | 1 credit per model request                       |
| Claude Sonnet 4.6   | 8 credits per model request                      |
| Dialent recognition | 2 credits per transcribed turn, up to 45 seconds |
| Dialent voice       | 2 credits per started block of 500 characters    |

Managed rates are configurable on the backend. A multi-step AI operation can use more than one model request. The server reserves credits before contacting a provider, prevents repeated processing of the same request ID, and releases the reservation if the provider fails before delivering a usable result. A stream that already delivered usable output has incurred usage. PostgreSQL marks reservations older than three minutes as interrupted on startup and on the account’s next usage. This lets an earlier deployment finish settling recent requests during a restart. Provider request bodies and responses are not stored in the ledger.

The service sends one recording per completed speaking turn and receives the transcript in the same request. `OPENROUTER_STT_MODEL` defaults to Whisper Large V3 Turbo. `OPENROUTER_TTS_MODEL` and `OPENROUTER_TTS_VOICE` default to Kokoro 82M and `af_alloy`. To change the hosted voice, set both variables to a compatible model and voice that return MP3. Set `STT_CREDITS` or `TTS_CREDITS` to `0` to disable that hosted feature. Personal Soniox and ElevenLabs keys are used directly from the iPhone app.

## Verify locally

```sh
cd backend
go test -race -tags 'libsqlite3 sqlite_omit_load_extension' ./...
```

The backend tests use a temporary database, mock provider responses, and signed-in HTTP flows. The app suite covers its existing local paths, including personal AI credentials and on-device speech state. Live provider calls and StoreKit purchases require signed credentials and a configured sandbox.

Run the same ledger tests against a disposable PostgreSQL database by setting
`DIALENT_TEST_DATABASE_URL` to its connection URL. Each test creates and removes
its own schema.
