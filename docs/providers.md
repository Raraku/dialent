# AI and speech providers

The web preview uses scripted replies with sample content. To try a live provider, use a native iOS build. Provider requests can incur charges.

## Hosted and self-hosted services

The iPhone app works with personal providers, the [self-hosted Go server](../backend/README.md) or Dialent Cloud. You can build the app without a cloud account or access to any private repository.

- **Dialent Cloud** supports guest credits and optional Apple linking. The hosted API uses Apple App Attest on approved builds on supported iPhones with iOS 27 or later.
- **Self-hosting** uses your own HTTPS origin, Apple sign-in configuration, providers and billing credentials. The included server uses the original Apple sign-in flow. To configure it, follow the [backend guide](../backend/README.md). Keep all server credentials out of the app.
- **Client compatibility** uses the versioned `/v1` API. The client offers guest purchases when `GET /v1/catalog` returns `guest_credits: true`. Older catalogs omit this field. The included self-hosted server has no App Attest challenge route, so a 404 on that route is supported for custom origins only. Both official origins require proof.

## Personal and managed AI

In **Settings → AI connection**, save an OpenAI-compatible endpoint and a model. Enter the provider key on the phone.

When you use AI, requests can contain the goal, brief, relevant conversation history, memory, and excerpts from notes or attachments. Check the selected provider and its data practices before adding private material. Turning off saved transcripts controls local history. The provider still receives the context needed to answer.

## Web search and sources

To let agents look up current information during practice, open **Settings → AI connection → Firecrawl web search**, enter your Firecrawl API key, and enable search. Use a model that supports Chat Completions function calling. A model turn that can choose to search starts with a JSON completion. After a lookup, the answer uses the endpoint’s stream setting. Firecrawl receives the query, and your AI endpoint receives the result snippets. You can remove the Firecrawl key from the same screen. [Firecrawl Search API](https://docs.firecrawl.dev/api-reference/endpoint/search)

With a saved global OpenRouter connection (`https://openrouter.ai/api/v1`) and a model that supports tool calling, you can enable **OpenRouter web search and fetch** in **Settings → AI connection**. It uses your saved OpenRouter key and takes priority over Firecrawl for practice replies when both are enabled. OpenRouter uses Exa for search and its own fetch engine to read public pages. [OpenRouter web search](https://openrouter.ai/docs/guides/features/server-tools/web-search), [OpenRouter web fetch](https://openrouter.ai/docs/guides/features/server-tools/web-fetch)

During practice, ask “Search for Roman amphitheatres and save the relevant sections” or say “Save those search results” after a lookup. The model selects up to three source blocks by ID. Dialent saves their original text and links under **What it remembers**, even with transcripts off. Firecrawl can retrieve page sections for a combined search-and-save request. OpenRouter imports excerpts it returns in citations. [OpenRouter web search](https://openrouter.ai/docs/guides/features/server-tools/web-search)

## Speech

Spoken practice defaults to on-device Apple recognition and playback. Choose OpenRouter in **Settings → Recognition** or **Settings → Voice** to use your key and select a model. Soniox recognition and ElevenLabs voice remain available with personal keys. Dialent credits use OpenRouter for both speech services. Transcript saving is optional. A saved recap can suggest the focus for your next conversation.

An online recognizer receives audio. An online voice service receives the text to speak. Check the [privacy policy](https://dialent.app/privacy) and [security guidance](../SECURITY.md) before using sensitive content.

## Guest credits on Dialent Cloud

In **Settings → Credits & providers**, choose **Continue as guest** to buy a refill or subscribe without a Dialent login. The App Store still confirms payment. Use **Sign in with Apple** to add the remaining credits to your Apple-linked balance before reinstalling or switching devices. Guest credits depend on a key on this iPhone. A local library reset preserves that key. Deleting the guest account permanently removes its unused credits. Manage subscriptions separately through Apple.
