import { z } from 'zod';
import type { FetchTransport } from '@/services/inference/openai-compatible';
import { readJson } from '@/services/inference/sse';
import { maxSearchQueryLength, type WebSearch } from '@/services/ports';

const searchUrl = 'https://api.firecrawl.dev/v2/search';
const maxResults = 3;
const timeoutMs = 8_000;

const responseSchema = z.object({
  success: z.literal(true),
  data: z.union([z.object({ web: z.array(z.unknown()) }), z.array(z.unknown())]),
});
const resultSchema = z.object({
  url: z
    .url({ protocol: /^https?$/ })
    .max(600)
    .nullish(),
  markdown: z.string().nullish(),
  metadata: z
    .object({
      sourceURL: z.string().optional(),
      url: z.string().optional(),
      title: z.string().optional(),
    })
    .nullish(),
  title: z.string().nullish(),
  description: z.string().nullish(),
});

export function createFirecrawlSearch(apiKey: string, transport: FetchTransport): WebSearch {
  return async (query, signal, includeSections = false) => {
    query = query.trim();
    if (!query || query.length > maxSearchQueryLength || /[\x00-\x1f\x7f]/u.test(query))
      return { error: 'The web search query was invalid.' };

    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal.aborted) return { error: 'Web search was cancelled.' };
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, timeoutMs);
    try {
      const response = await transport(searchUrl, {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'Cache-Control': 'no-store',
        },
        body: JSON.stringify({
          query,
          sources: ['web'],
          limit: maxResults,
          ...(includeSections
            ? { scrapeOptions: { formats: ['markdown'], onlyMainContent: true } }
            : {}),
        }),
      });
      if (controller.signal.aborted) return { error: 'Web search was interrupted.' };
      if (response.redirected || (response.url && response.url !== searchUrl))
        return { error: 'Firecrawl redirected the search request.' };
      if (response.status === 401 || response.status === 403)
        return { error: 'Firecrawl denied access. Check the Firecrawl API key in Settings.' };
      if (response.status === 402 || response.status === 429)
        return { error: 'Firecrawl reported a usage limit.' };
      if (response.status !== 200 || !response.body)
        return { error: 'Firecrawl could not complete the search.' };

      const parsed = responseSchema.safeParse(await readJson(response.body, controller.signal));
      if (!parsed.success) return { error: 'Firecrawl returned an unreadable search response.' };
      const data = parsed.data.data;
      const results = (Array.isArray(data) ? data : data.web)
        .slice(0, maxResults)
        .flatMap((item) => {
          const result = resultSchema.safeParse(item);
          if (!result.success) return [];
          const { title, description, markdown, metadata } = result.data;
          const sourceUrl = z
            .url({ protocol: /^https?$/ })
            .safeParse(result.data.url ?? metadata?.sourceURL ?? metadata?.url);
          if (!sourceUrl.success) return [];
          const url = new URL(sourceUrl.data);
          if (url.username || url.password || url.href.length > 600) return [];
          return [
            {
              url: url.href,
              title: (title ?? metadata?.title)?.slice(0, 180) ?? '',
              description: description?.slice(0, 420) ?? '',
              ...(includeSections && markdown ? { markdown: markdown.slice(0, 24_000) } : {}),
            },
          ];
        });
      return { results };
    } catch {
      return { error: 'Firecrawl could not complete the search.' };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      abort();
    }
  };
}
