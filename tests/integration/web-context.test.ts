import { describe, expect, it, vi } from 'vitest';
import { requestIdSchema } from '@/domain/contracts';
import { generateReply } from '@/services/inference/generate-text';
import {
  createOpenAICompatibleProvider,
  type FetchTransport,
} from '@/services/inference/openai-compatible';
import { openRouterBaseUrl } from '@/services/inference/openrouter-web';
import type { ModelRequest } from '@/services/ports';
import { createFirecrawlSearch } from '@/services/search/firecrawl';

const searchUrl = 'https://api.firecrawl.dev/v2/search';
const sourceUrl = 'https://museum.example/excavations';
const excerpt = `Unchanged, including punctuation: ${'A new road passed the east gate. '.repeat(25)}Done.`;
const request: ModelRequest = {
  request_id: requestIdSchema.parse('practice-web-context'),
  generation: 1,
  purpose: 'conversation',
  instructions: 'Use plain text.',
  messages: [{ role: 'user', content: 'Search for excavations and save the relevant sections.' }],
};

function call(name: string, args: object) {
  return Response.json({
    choices: [
      {
        finish_reason: 'tool_calls',
        message: {
          tool_calls: [
            {
              id: 'call_fixture',
              type: 'function',
              function: { name, arguments: JSON.stringify(args) },
            },
          ],
        },
      },
    ],
  });
}

function endpoint(transport: FetchTransport, hosted = false) {
  const result = createOpenAICompatibleProvider(
    {
      baseUrl: hosted ? openRouterBaseUrl : 'https://ai.example/v1',
      apiKey: 'fixture-model-key',
      modelId: 'test',
      streaming: true,
    },
    transport,
    hosted
      ? { openRouterWebTools: true }
      : { searchWeb: createFirecrawlSearch('fixture-search-key', transport) },
  );
  if (!result.ok) throw new Error(result.error.message);
  return result.value.provider;
}

describe('source block imports', () => {
  it('imports selected Firecrawl page sections verbatim with one search and one selection', async () => {
    const transport = vi.fn<FetchTransport>(async (url, init) => {
      const body = JSON.parse(String(init.body));
      if (url === searchUrl) {
        expect(body.scrapeOptions).toEqual({ formats: ['markdown'], onlyMainContent: true });
        return Response.json({
          success: true,
          data: {
            web: [
              {
                markdown: `## Overview\n\nA different excavation.\n\n## East gate\n\n${excerpt}`,
                metadata: { sourceURL: sourceUrl, title: 'City Museum' },
              },
            ],
          },
        });
      }
      if (body.tools[0].function.name === 'web_search')
        return call('web_search', { query: 'east gate excavation' });
      expect(body.tools).toHaveLength(1);
      expect(body.messages[2].content).not.toContain(excerpt);
      expect(JSON.parse(body.messages[2].content)[1]).toMatchObject({
        id: 2,
        heading: 'East gate',
      });
      return call('import_web_context', { block_ids: [2] });
    });
    const result = await generateReply(
      endpoint(transport),
      { ...request, webContextImport: 'search' },
      new AbortController().signal,
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        importedWebBlocks: [
          {
            text: excerpt,
            web_source: { url: sourceUrl, title: 'City Museum', heading: 'East gate' },
          },
        ],
      },
    });
    expect(transport).toHaveBeenCalledTimes(3);
  });

  it('imports OpenRouter search citations and reuses streamed excerpts without a second search', async () => {
    const annotations = [
      {
        type: 'url_citation',
        url_citation: { url: 'invalid URL', content: 'This source cannot be saved.' },
      },
      {
        type: 'url_citation',
        url_citation: {
          url: sourceUrl,
          title: 'City Museum',
          content: 'Unrelated excerpt.\n[...]\n' + excerpt,
        },
      },
    ];
    const transport = vi.fn<FetchTransport>(async (_url, init) => {
      const body = JSON.parse(String(init.body));
      if (body.tools[0].type === 'openrouter:web_search') {
        if (body.stream)
          return new Response(
            [
              {
                choices: [
                  { delta: { content: 'City Museum describes the find.' }, finish_reason: null },
                ],
              },
              { choices: [{ delta: { annotations }, finish_reason: 'stop' }] },
            ]
              .map((value) => `data: ${JSON.stringify(value)}\n\n`)
              .join(''),
            {
              headers: { 'content-type': 'text/event-stream' },
            },
          );
        return Response.json({
          choices: [
            { finish_reason: 'stop', message: { content: 'Found a source.', annotations } },
          ],
        });
      }
      expect(body.tools.map((tool: { type: string }) => tool.type)).toEqual(['function']);
      return call('import_web_context', { block_ids: [2] });
    });
    const provider = endpoint(transport, true);
    const signal = new AbortController().signal;
    const searched = await generateReply(provider, request, signal);
    if (!searched.ok || !('text' in searched.value) || !searched.value.webBlocks)
      throw new Error('Expected streamed source excerpts.');
    const saved = await generateReply(
      provider,
      {
        ...request,
        webContextImport: 'recent',
        recentWebBlocks: searched.value.webBlocks,
      },
      signal,
    );
    const fromOneRequest = await generateReply(
      provider,
      { ...request, webContextImport: 'search' },
      signal,
    );
    expect(saved).toMatchObject({
      ok: true,
      value: { importedWebBlocks: [{ text: excerpt, web_source: { url: sourceUrl } }] },
    });
    expect(fromOneRequest).toEqual(saved);
    expect(transport).toHaveBeenCalledTimes(4);
  });

  it('rejects unknown block IDs and URLs without source text', async () => {
    const transport = vi.fn<FetchTransport>(async () =>
      call('import_web_context', { block_ids: [9] }),
    );
    const signal = new AbortController().signal;
    const invalid = await generateReply(
      endpoint(transport, true),
      {
        ...request,
        webContextImport: 'recent',
        recentWebBlocks: [{ text: excerpt, web_source: { url: sourceUrl, title: 'City Museum' } }],
      },
      signal,
    );
    expect(invalid).toMatchObject({ ok: false, error: { code: 'invalid_response' } });

    transport.mockClear();
    transport.mockResolvedValueOnce(
      Response.json({
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: 'A model-authored alternative.',
              annotations: [{ type: 'url_citation', url_citation: { url: sourceUrl } }],
            },
          },
        ],
      }),
    );
    const missing = await generateReply(
      endpoint(transport, true),
      { ...request, webContextImport: 'search' },
      signal,
    );
    expect(missing).toEqual({
      ok: false,
      error: {
        code: 'invalid_response',
        message: 'The search returned no source text I could import.',
      },
    });
    expect(transport).toHaveBeenCalledOnce();
  });
});
