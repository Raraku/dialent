# Dialent managed services

The Go service owns the credit balance and sends managed chat, recognition, and voice requests to OpenRouter. The iPhone app keeps its library, saved AI endpoint and personal speech keys. People can use their own AI endpoint, their own speech keys, and Apple speech without a Dialent account. Choose a speech provider from **Settings → Recognition** or **Settings → Voice**. Open **Settings → Credits & providers** for balances, purchases, and managed AI models.

## Start the backend

Use Go 1.24 or newer, a C compiler, the platform SQLite development library, and a writable directory for the database. The example environment file lists all settings. Store the SQLite database on a persistent volume, run one process per database, and back it up. Use a separate database and webhook for sandbox billing.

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

Before App Store submission, implement in-app account deletion with Apple token revocation, add the applicable privacy disclosures, and verify the sandbox flow on a physical device. The current local data wipe removes device data and credentials. [Apple account deletion requirements](https://developer.apple.com/support/offering-account-deletion-in-your-app/)

## Credits

Subscription purchases and renewals add credits. Refills are consumable App Store products. Unspent credits carry over, including after cancellation. Starter credits are optional and default to zero. Spending draws from starter, subscription, then refill credits.

| Managed service     | Default rate                                     |
| ------------------- | ------------------------------------------------ |
| Claude Haiku 4.5    | 3 credits per model request                      |
| Gemma 4 31B         | 1 credit per model request                       |
| Claude Sonnet 4.6   | 8 credits per model request                      |
| Dialent recognition | 2 credits per transcribed turn, up to 45 seconds |
| Dialent voice       | 2 credits per started block of 500 characters    |

Managed rates are configurable on the backend. A multi-step AI operation can use more than one model request. The server reserves credits before contacting a provider, prevents repeated processing of the same request ID, and releases the reservation if the provider fails before delivering a usable result. A stream that already delivered usable output has incurred usage. After an interrupted process the database records outstanding reservations as interrupted for reconciliation. Provider request bodies and responses are not stored in the ledger.

The service sends one recording per completed speaking turn and receives the transcript in the same request. `OPENROUTER_STT_MODEL` defaults to Whisper Large V3 Turbo. `OPENROUTER_TTS_MODEL` and `OPENROUTER_TTS_VOICE` default to Kokoro 82M and `af_alloy`. To change the hosted voice, set both variables to a compatible model and voice that return MP3. Set `STT_CREDITS` or `TTS_CREDITS` to `0` to disable that hosted feature. Personal Soniox and ElevenLabs keys are used directly from the iPhone app.

## Verify locally

```sh
cd backend
go test -race -tags 'libsqlite3 sqlite_omit_load_extension' ./...
```

The backend tests use a temporary database, mock provider responses, and signed-in HTTP flows. The app suite covers its existing local paths, including personal AI credentials and on-device speech state. Live provider calls and StoreKit purchases require signed credentials and a configured sandbox.
