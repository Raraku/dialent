# AI and speech providers

The web preview uses scripted replies with sample content. To try a live provider, use a native iOS build. Provider requests can incur charges.

## Personal and managed AI

In **Settings → AI connection**, save an OpenAI-compatible endpoint and a model. Enter the provider key on the phone. For the optional managed service, follow the [backend guide](../backend/README.md) to configure the app and server separately.

When you use AI, requests can contain the goal, brief, relevant conversation history, memory, and excerpts from notes or attachments. Check the selected provider and its data practices before adding private material. Turning off saved transcripts controls local history. The provider still receives the context needed to answer.

## Web search and sources

To let agents look up current information during practice, open **Settings → AI connection → Firecrawl web search**, enter your Firecrawl API key, and enable search. Use a model that supports Chat Completions function calling. A model turn that can choose to search starts with a JSON completion. After a lookup, the answer uses the endpoint’s stream setting. Firecrawl receives the query, and your AI endpoint receives the result snippets. You can remove the Firecrawl key from the same screen. [Firecrawl Search API](https://docs.firecrawl.dev/api-reference/endpoint/search)

With a saved global OpenRouter connection (`https://openrouter.ai/api/v1`) and a model that supports tool calling, you can enable **OpenRouter web search and fetch** in **Settings → AI connection**. It uses your saved OpenRouter key and takes priority over Firecrawl for practice replies when both are enabled. OpenRouter uses Exa for search and its own fetch engine to read public pages. [OpenRouter web search](https://openrouter.ai/docs/guides/features/server-tools/web-search), [OpenRouter web fetch](https://openrouter.ai/docs/guides/features/server-tools/web-fetch)

During practice, ask “Search for Roman amphitheatres and save the relevant sections” or say “Save those search results” after a lookup. The model selects up to three source blocks by ID. Dialent saves their original text and links under **What it remembers**, even with transcripts off. Firecrawl can retrieve page sections for a combined search-and-save request. OpenRouter imports excerpts it returns in citations. [OpenRouter web search](https://openrouter.ai/docs/guides/features/server-tools/web-search)

## Speech

Spoken practice defaults to on-device Apple recognition and playback. Choose OpenRouter in **Settings → Recognition** or **Settings → Voice** to use your key and select a model. Soniox recognition and ElevenLabs voice remain available with personal keys. Dialent credits use OpenRouter for both speech services. **Settings → Credits & providers** handles App Store subscriptions and refills through RevenueCat. See the [Go backend setup](../backend/README.md). Transcript saving is optional. A saved recap can suggest the focus for your next conversation.

An online recognizer receives audio. An online voice service receives the text to speak. Check the [privacy policy](https://dialent.app/privacy) and [security guidance](../SECURITY.md) before using sensitive content.
