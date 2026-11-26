import { describe, expect, it, vi } from 'vitest';
import { requestIdSchema } from '@/domain/contracts';
import { generateText } from '@/services/inference/generate-text';
import { createOpenAICompatibleProvider } from '@/services/inference/openai-compatible';
import type { ModelRequest, WebSearch } from '@/services/ports';
import { createFirecrawlSearch } from '@/services/search/firecrawl';

const modelUrl = 'https://ai.example/v1/chat/completions';
const searchUrl = 'https://api.firecrawl.dev/v2/search';
const key = 'fixture-search-key';
const query = 'Roman amphitheatre recent excavations';
const source = {
  url: 'https://museum.example/excavations',
  title: 'City Museum',
  description: 'A new excavation uncovered the entrance ramp.',
};
const reply = 'City Museum reports that a new excavation uncovered the entrance ramp.';
const request: ModelRequest = {
  request_id: requestIdSchema.parse('practice-with-search'),
  generation: 1,
  purpose: 'conversation',
  instructions: 'Use plain text.',
  messages: [{ role: 'user', content: 'Look up recent excavations. Private practice context.' }],
};
const toolCall = {
  id: 'call_42',
  type: 'function',
  function: { name: 'web_search', arguments: JSON.stringify({ query }) },
};

function requestSearch(call = toolCall) {
  return Response.json({
    choices: [
      {
        index: 0,
        finish_reason: 'tool_calls',
        message: { content: 'One moment.', tool_calls: [call] },
      },
    ],
  });
}

function makeProvider(
  transport: Parameters<typeof createOpenAICompatibleProvider>[1],
  searchWeb: WebSearch,
) {
  const result = createOpenAICompatibleProvider(
    {
      baseUrl: 'https://ai.example/v1',
      apiKey: 'fixture-model-key',
      modelId: 'test',
      streaming: true,
    },
    transport,
    { searchWeb },
  );
  if (!result.ok) throw new Error(result.error.message);
  return result.value.provider;
}

describe('Firecrawl practice search', () => {
  it('sends only the query to Firecrawl and supplies bounded results to the final model reply', async () => {
    const transport = vi.fn(async (url: string, init: RequestInit) => {
      if (url === searchUrl)
        return Response.json({
          success: true,
          data: { web: [{ ...source, markdown: 'unused' }, { url: 'file:///tmp/private' }] },
        });
      const body = JSON.parse(String(init.body));
      if (body.tools) return requestSearch();
      const delta = { choices: [{ delta: { content: reply }, finish_reason: 'stop' }] };
      return new Response(`data: ${JSON.stringify(delta)}\n\ndata: [DONE]\n\n`, {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    });
    const provider = makeProvider(transport, createFirecrawlSearch(key, transport));
    const result = await generateText(provider, request, new AbortController().signal, 1000);
    expect(result).toEqual({ ok: true, value: reply });

    expect(transport.mock.calls.map(([url]) => url)).toEqual([modelUrl, searchUrl, modelUrl]);
    const [initial, search, final] = transport.mock.calls.map(([, init]) => init);
    expect(JSON.parse(String(initial?.body))).toMatchObject({
      stream: false,
      tools: [{ function: { name: 'web_search' } }],
    });
    expect(JSON.parse(String(search?.body))).toEqual({ query, sources: ['web'], limit: 3 });
    expect(search).toMatchObject({
      redirect: 'manual',
      headers: { Authorization: `Bearer ${key}` },
    });
    for (const completion of [initial, final]) {
      expect(completion?.headers).toMatchObject({ Authorization: 'Bearer fixture-model-key' });
      expect(completion?.body).not.toContain(key);
    }
    const followup = JSON.parse(String(final?.body));
    expect(followup.stream).toBe(true);
    expect(followup.tools).toBeUndefined();
    expect(followup.messages.slice(-2)).toEqual([
      { role: 'assistant', content: null, tool_calls: [toolCall] },
      { role: 'tool', tool_call_id: toolCall.id, content: JSON.stringify({ results: [source] }) },
    ]);
  });

  it('answers without a lookup when the model returns text and keeps tools out of drafting', async () => {
    const searchWeb = vi.fn<WebSearch>();
    const transport = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'A reply.' } }] }),
    );
    const provider = makeProvider(transport, searchWeb);
    const signal = new AbortController().signal;
    await expect(generateText(provider, request, signal, 1000)).resolves.toMatchObject({
      ok: true,
    });
    await expect(
      generateText(provider, { ...request, purpose: 'draft' }, signal, 1000),
    ).resolves.toMatchObject({ ok: true });
    expect(searchWeb).not.toHaveBeenCalled();
    expect(JSON.parse(String(transport.mock.lastCall?.[1].body))).not.toHaveProperty('tools');
  });

  it('passes an actionable error to the model for a rejected Firecrawl key without leaking the response', async () => {
    const transport = vi.fn(async () =>
      Response.json({ error: 'private details' }, { status: 401 }),
    );
    const searchWeb = createFirecrawlSearch(key, transport);
    await expect(searchWeb(query, new AbortController().signal)).resolves.toEqual({
      error: 'Firecrawl denied access. Check the Firecrawl API key in Settings.',
    });
  });

  it('rejects invalid queries and aborts without requesting a final completion', async () => {
    const transport = vi.fn(async () => requestSearch());
    const firecrawl = createFirecrawlSearch(key, transport);
    const controller = new AbortController();
    await expect(firecrawl(' ', controller.signal)).resolves.toHaveProperty('error');
    expect(transport).not.toHaveBeenCalled();

    const searchWeb = vi.fn<WebSearch>(async (_query, signal) => {
      controller.abort();
      expect(signal.aborted).toBe(true);
      return { results: [source] };
    });
    const provider = makeProvider(transport, searchWeb);
    await expect(generateText(provider, request, controller.signal, 1000)).resolves.toMatchObject({
      ok: false,
      error: { code: 'cancelled' },
    });
    expect(searchWeb).toHaveBeenCalledTimes(1);
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
