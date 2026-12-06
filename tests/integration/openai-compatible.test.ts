import { describe, expect, it, vi } from 'vitest';
import { requestIdSchema, type EventEnvelope, type ModelEvent } from '@/domain/contracts';
import type { ModelRequest, TextGenerationPort } from '@/services/ports';
import { testConnection } from '@/services/inference/connection-test';
import { generateReply } from '@/services/inference/generate-text';
import { fixturePracticeVisuals } from '@/fixtures/practice-visuals';
import { bindInferenceActivity, type InferenceActivity } from '@/services/inference/activity';
import { openRouterBaseUrl } from '@/services/inference/openrouter-web';
import {
  createOpenAICompatibleProvider,
  defaultBaseUrl,
  testTokenLimit,
  validateConnection,
  type FetchTransport,
} from '@/services/inference/openai-compatible';

const draft = {
  baseUrl: 'https://test.example/api/v1///',
  modelId: 'test-model',
  apiKey: 'fixture-key',
  streaming: true,
  legacyTokenLimit: false,
};
const request = {
  request_id: requestIdSchema.parse('adapter-test'),
  generation: 3,
  purpose: 'conversation' as const,
  instructions: 'Use plain text.',
  messages: [{ role: 'user' as const, content: 'Synthetic text.' }],
};
const content = 'Good day 👋';
const completion = { choices: [{ index: 0, finish_reason: 'stop', message: { content } }] };
const usage = { prompt_tokens: 11, completion_tokens: 4 };

function provider(
  fetch: FetchTransport,
  options: Parameters<typeof createOpenAICompatibleProvider>[2] = {},
  changes: Partial<typeof draft> = {},
) {
  const result = createOpenAICompatibleProvider({ ...draft, ...changes }, fetch, options);
  if (!result.ok) throw new Error(result.error.message);
  return result.value.provider;
}

async function collect(
  adapter: TextGenerationPort,
  signal = new AbortController().signal,
  input: ModelRequest = request,
) {
  const events: EventEnvelope<ModelEvent>[] = [];
  for await (const event of adapter.stream(input, signal)) events.push(event);
  return events;
}

function sse(...events: unknown[]) {
  return events
    .map((event) => `data: ${typeof event === 'string' ? event : JSON.stringify(event)}\r\n\r\n`)
    .join('');
}

function wire(text: string) {
  const bytes = new TextEncoder().encode(text);
  let offset = 0;
  return new Response(
    new ReadableStream({
      pull(controller) {
        if (offset === bytes.length) controller.close();
        else
          controller.enqueue(bytes.slice(offset, (offset += Math.min(3, bytes.length - offset))));
      },
    }),
    { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
  );
}

const delta = (content: string) => ({
  choices: [{ index: 0, finish_reason: null, delta: { content } }],
});
const terminal = { choices: [{ index: 0, finish_reason: 'stop', delta: {} }] };

describe('OpenAI-compatible connection', () => {
  it('shares only the catalog until the model requests a saved attachment passage', async () => {
    const opening = 'PRIVATE_FIRST_SECTION '.repeat(170);
    const passage = 'The compact furnace reaches 820 degrees.';
    const call = {
      id: 'call_attachment',
      type: 'function',
      function: {
        name: 'read_agent_attachment',
        arguments: JSON.stringify({ reads: [{ id: 1, query: 'compact furnace' }] }),
      },
    };
    const send = vi
      .fn<FetchTransport>()
      .mockResolvedValueOnce(
        Response.json({
          choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [call] } }],
          usage,
        }),
      )
      .mockResolvedValueOnce(wire(sse(delta(content), terminal, { choices: [], usage }, '[DONE]')));
    const input = {
      ...request,
      savedAttachments: [
        { name: 'Lab manual.md', text: opening + passage, excerpt: false },
        { name: 'Other.txt', text: 'UNREQUESTED FILE CONTENT', excerpt: false },
      ],
    };
    const searchWeb = vi.fn();
    const events = await collect(provider(send, { searchWeb }), undefined, input);
    const first = JSON.parse(String(send.mock.calls[0]![1].body));
    expect(first).toMatchObject({
      tools: [
        { type: 'function', function: { name: 'web_search' } },
        { type: 'function', function: { name: 'read_agent_attachment' } },
      ],
      stream: false,
    });
    expect(JSON.stringify(first.messages)).toContain('Lab manual.md');
    expect(JSON.stringify(first.messages)).not.toContain('PRIVATE_FIRST_SECTION');
    expect(JSON.stringify(first.messages)).not.toContain(passage);

    const second = JSON.parse(String(send.mock.calls[1]![1].body));
    expect(second.tools).toBeUndefined();
    expect(searchWeb).not.toHaveBeenCalled();
    expect(second.stream).toBe(true);
    const tool = second.messages.at(-1);
    expect(tool).toMatchObject({ role: 'tool', tool_call_id: call.id });
    expect(JSON.parse(tool.content).passages[0]).toMatchObject({
      id: 1,
      name: 'Lab manual.md',
      text: expect.stringContaining(passage),
      next_offset: null,
    });
    expect(JSON.stringify(second.messages)).not.toContain('UNREQUESTED FILE CONTENT');
    expect(events.at(-1)?.payload).toMatchObject({
      type: 'response.completed',
      input_tokens: 22,
      output_tokens: 8,
    });
  });

  it('keeps ordinary practice available if the endpoint rejects attachment tools', async () => {
    const send = vi
      .fn<FetchTransport>()
      .mockResolvedValueOnce(
        Response.json(
          {
            error: { code: 'unsupported_parameter', param: 'tools' },
          },
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(Response.json(completion));
    const events = await collect(provider(send), undefined, {
      ...request,
      savedAttachments: [{ name: 'Private filename.txt', text: 'LOCAL ONLY', excerpt: false }],
    });
    const fallback = JSON.parse(String(send.mock.calls[1]![1].body));
    expect(fallback.tools).toBeUndefined();
    expect(JSON.stringify(fallback.messages)).not.toContain('Private filename');
    expect(events.at(-1)?.payload.type).toBe('response.completed');
  });

  it.each(['json', 'streaming'])(
    'delivers narration and a visual through %s without requiring tools',
    async (format) => {
      const visual = fixturePracticeVisuals['agent-indexes']!;
      const spoken = 'The index adds two milliseconds in this example.';
      const block = `\n\n\`\`\`practice-visual\n${JSON.stringify(visual)}\n\`\`\``;
      const send = vi.fn<FetchTransport>().mockImplementation(async () =>
        format === 'json'
          ? Response.json({
              choices: [{ finish_reason: 'stop', message: { content: spoken + block } }],
            })
          : wire(
              sse(
                delta(spoken),
                delta(block.slice(0, 10)),
                delta(block.slice(10)),
                terminal,
                '[DONE]',
              ),
            ),
      );
      const input = { ...request, practiceVisual: { previous: visual } };
      const reply = await generateReply(provider(send), input, new AbortController().signal);
      expect(reply).toEqual({ ok: true, value: { text: spoken, visual } });
      const body = JSON.parse(String(send.mock.calls[0]![1].body));
      expect(body).not.toHaveProperty('tools');
      expect(body.messages[0].content).toContain('practice-visual');
      expect(body.messages[1].content).toContain(JSON.stringify(visual));
      expect(body.messages.at(-1)).toEqual(request.messages[0]);
    },
  );

  it.each(['json', 'streaming'])('reads one complete %s save-context call', async (format) => {
    const call = { index: 0, id: 'call_note', type: 'function' } as const;
    const args = '{"text":"I use basalt in the workshop."}';
    const choice = (fields: unknown, finish: string | null = null) => ({
      choices: [{ index: 0, finish_reason: finish, delta: fields }],
    });
    const send = vi.fn<FetchTransport>().mockImplementation(async () =>
      format === 'json'
        ? Response.json({
            choices: [
              {
                finish_reason: 'tool_calls',
                message: {
                  tool_calls: [{ ...call, function: { name: 'save_context', arguments: args } }],
                },
              },
            ],
          })
        : wire(
            sse(
              choice({ role: 'assistant' }),
              choice({
                tool_calls: [
                  { ...call, function: { name: 'save_context', arguments: args.slice(0, 12) } },
                ],
              }),
              choice({
                tool_calls: [
                  { index: 0, id: null, function: { name: null, arguments: args.slice(12) } },
                ],
              }),
              choice({}, 'tool_calls'),
              '[DONE]',
            ),
          ),
    );
    const adapter = provider(send);
    const events = await collect(adapter, undefined, { ...request, offerContextTool: true });
    expect(events.map(({ payload }) => payload)).toEqual([
      {
        type: 'response.completed',
        transport: format,
        context_note: 'I use basalt in the workshop.',
      },
    ]);
    expect(JSON.parse(String(send.mock.calls[0]![1].body))).toMatchObject({
      tools: [{ type: 'function', function: { name: 'save_context' } }],
    });
    const unsolicited = await collect(adapter);
    expect(unsolicited.at(-1)?.payload.type).toBe('response.failed');
    expect(JSON.parse(String(send.mock.calls[1]![1].body))).not.toHaveProperty('tools');
  });

  it.each([
    ['stop', 'save_context', '{"text":"Complete arguments with the wrong finish."}'],
    ['tool_calls', 'save_context', '{"text":"Incomplete'],
    ['tool_calls', 'other', '{"text":"Unknown function."}'],
    [
      'tool_calls',
      'save_context',
      '{"text":"Attempt to select a target.","agentId":"another-agent"}',
    ],
  ])('rejects an invalid tool response (%s, %s)', async (finish, name, args) => {
    const adapter = provider(async () =>
      Response.json({
        choices: [
          {
            finish_reason: finish,
            message: {
              tool_calls: [
                { id: 'call_note', type: 'function', function: { name, arguments: args } },
              ],
            },
          },
        ],
      }),
    );
    const events = await collect(adapter, undefined, { ...request, offerContextTool: true });
    expect(events.at(-1)?.payload).toMatchObject({
      type: 'response.failed',
      code: 'invalid_response',
    });
  });

  it.each(
    (['json', 'streaming'] as const).flatMap((transport) =>
      (['conversation', 'draft', 'recap', 'connection_test'] as const).map((purpose) => ({
        transport,
        purpose,
      })),
    ),
  )(
    'accepts a complete long $transport $purpose reply while preserving the token limit',
    async ({ transport, purpose }) => {
      const reply = 'Here is a longer explanation with a concrete example. '.repeat(300).trim();
      expect(reply.length).toBeGreaterThan(12_000);
      const response = () =>
        transport === 'json'
          ? Response.json({
              choices: [{ finish_reason: 'stop', message: { content: reply } }],
              usage: { completion_tokens: 315 },
            })
          : wire(
              sse(
                delta(reply.slice(0, 900)),
                delta(reply.slice(900)),
                terminal,
                { choices: [], usage: { completion_tokens: 315 } },
                '[DONE]',
              ),
            );
      const send = vi.fn<FetchTransport>().mockImplementation(async () => response());
      const events = await collect(provider(send), undefined, { ...request, purpose });
      expect(
        events
          .filter(({ payload }) => payload.type === 'text.delta')
          .map(({ payload }) => (payload.type === 'text.delta' ? payload.text : ''))
          .join(''),
      ).toBe(reply);
      expect(events.at(-1)?.payload).toMatchObject({
        type: 'response.completed',
        output_tokens: 315,
      });
      expect(JSON.parse(String(send.mock.calls[0]![1].body))).toMatchObject({
        max_completion_tokens: 4096,
      });
      expect(send).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['Firecrawl', 'OpenRouter'])(
    'can save a context note when %s web tools are enabled',
    async (webProvider) => {
      const searchWeb = vi.fn(async () => ({ results: [] }));
      const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
        Response.json({
          choices: [
            {
              finish_reason: 'tool_calls',
              message: {
                tool_calls: [
                  {
                    id: 'call_note',
                    type: 'function',
                    function: {
                      name: 'save_context',
                      arguments: JSON.stringify({ text: 'I use basalt.' }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      );
      const hosted = webProvider === 'OpenRouter';
      const adapter = provider(fetch, hosted ? { openRouterWebTools: true } : { searchWeb }, {
        baseUrl: openRouterBaseUrl,
        streaming: false,
      });

      const events = await collect(adapter, undefined, { ...request, offerContextTool: true });
      expect(events.at(-1)?.payload).toMatchObject({
        type: 'response.completed',
        context_note: 'I use basalt.',
      });
      expect(searchWeb).not.toHaveBeenCalled();
      const { tools } = JSON.parse(String(fetch.mock.lastCall?.[1].body));
      expect(tools).toContainEqual(
        expect.objectContaining({
          type: 'function',
          function: expect.objectContaining({ name: 'save_context' }),
        }),
      );
      expect(tools).toHaveLength(hosted ? 3 : 2);
    },
  );

  it('streams the final answer from OpenRouter with both hosted web tools in a single request', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
      wire(sse(delta(content), terminal, '[DONE]')),
    );
    const adapter = provider(fetch, { openRouterWebTools: true }, { baseUrl: openRouterBaseUrl });
    const events = await collect(adapter);
    expect(events.map(({ payload }) => payload)).toEqual([
      { type: 'text.delta', text: content },
      { type: 'response.completed', transport: 'streaming' },
    ]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(JSON.parse(String(fetch.mock.lastCall?.[1].body))).toMatchObject({
      stream: true,
      tools: [
        { type: 'openrouter:web_search', parameters: { max_uses: 1 } },
        { type: 'openrouter:web_fetch', parameters: { max_uses: 1 } },
      ],
      stop_server_tools_when: [{ type: 'step_count_is', step_count: 2 }],
    });
  });

  it.each(['https://openrouter.ai.example/api/v1', 'https://eu.openrouter.ai/api/v1'])(
    'keeps hosted tools out of requests to %s',
    async (baseUrl) => {
      const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json(completion));
      await collect(provider(fetch, { openRouterWebTools: true }, { baseUrl, streaming: false }));
      expect(JSON.parse(String(fetch.mock.lastCall?.[1].body))).not.toHaveProperty('tools');
    },
  );

  it('keeps only reported counts and content-free request diagnostics', async () => {
    const records: InferenceActivity[] = [];
    const dispose = bindInferenceActivity(() => (record) => records.push(record));
    try {
      const json = await testConnection(
        provider(
          async () =>
            Response.json({
              ...completion,
              usage: { prompt_tokens: 13, completion_tokens: null, total_tokens: 17, cost: 0.01 },
            }),
          { maxTokens: testTokenLimit },
        ),
        new AbortController().signal,
      );
      expect(json).toEqual({ ok: true, value: { transport: 'json', input_tokens: 13 } });
      expect(records[0]).toMatchObject({
        purpose: 'connection_test',
        outcome: 'completed',
        output_limit: 2048,
        transport: 'json',
        http_status: 200,
        input_tokens: 13,
      });
      expect(records[0]).not.toHaveProperty('output_tokens');

      const streamed = await collect(
        provider(async () =>
          wire(
            sse(
              delta(content),
              terminal,
              { choices: [], usage: { prompt_tokens: 21 } },
              { choices: [], usage: { completion_tokens: 0 } },
              '[DONE]',
            ),
          ),
        ),
      );
      expect(streamed.at(-1)?.payload).toEqual({
        type: 'response.completed',
        transport: 'streaming',
        input_tokens: 21,
        output_tokens: 0,
      });
      expect(records[1]).toMatchObject({
        purpose: 'conversation',
        outcome: 'completed',
        transport: 'streaming',
        http_status: 200,
        input_tokens: 21,
        output_tokens: 0,
        output_limit: 4096,
      });
      await collect(
        provider(async () =>
          Response.json(
            {
              error: { code: 'rate_limit_exceeded', message: 'private server details' },
            },
            { status: 429 },
          ),
        ),
      );
      expect(records[2]).toMatchObject({
        purpose: 'conversation',
        outcome: 'failed',
        code: 'rate_limited',
        http_status: 429,
      });
      expect(records[2]).not.toHaveProperty('input_tokens');
      const capped = await collect(
        provider(async () =>
          wire(
            sse(
              delta(content),
              { choices: [{ index: 0, finish_reason: 'length', delta: {} }] },
              { choices: [], usage: { prompt_tokens: 41, completion_tokens: 1024 } },
              '[DONE]',
            ),
          ),
        ),
      );
      expect(capped.at(-1)?.payload).toMatchObject({
        type: 'response.failed',
        code: 'reply_token_limit',
      });
      expect(records[3]).toMatchObject({
        outcome: 'failed',
        code: 'reply_token_limit',
        input_tokens: 41,
        output_tokens: 1024,
      });
      expect(records.every((record) => record.elapsed_ms >= 0)).toBe(true);
      const raw = JSON.stringify(records);
      for (const secret of [
        draft.apiKey,
        draft.modelId,
        'test.example',
        'private server details',
        content,
        'Synthetic text.',
        'adapter-test',
      ])
        expect(raw).not.toContain(secret);
    } finally {
      dispose();
    }
  });

  it.each([
    'http://localhost:3000/v1',
    'https://name:secret@test.example/v1',
    'https://test.example/v1?key=secret',
    'https://test.example/v1#',
    'https://test.example/v1/chat/completions',
    'https:/test.example',
  ])('rejects unsafe or ambiguous base URL %s', (baseUrl) => {
    expect(validateConnection({ ...draft, baseUrl }).ok).toBe(false);
  });

  it('sends only synthetic input in the probe, to the configured HTTPS path, with bounded output', async () => {
    const send = vi.fn<FetchTransport>().mockResolvedValue(Response.json({ ...completion, usage }));
    const adapter = provider(send, { maxTokens: testTokenLimit });
    expect(await testConnection(adapter, new AbortController().signal)).toEqual({
      ok: true,
      value: { input_tokens: 11, output_tokens: 4, transport: 'json' },
    });
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe('https://test.example/api/v1/chat/completions');
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'manual',
      headers: { Authorization: 'Bearer fixture-key' },
    });
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: 'test-model',
      stream: true,
      max_completion_tokens: 2048,
      messages: [
        { role: 'system', content: 'Answer in plain text.' },
        { role: 'user', content: 'Say hello.' },
      ],
    });
    expect(String(init.body)).not.toContain(draft.apiKey);
  });

  it('normalizes fragmented Unicode SSE, usage, and a terminal marker into ordered events', async () => {
    const data =
      ': keepalive\r\n\r\n' +
      sse(delta('Good '), delta('day 👋'), terminal, { choices: [], usage }, '[DONE]');
    const send = vi.fn<FetchTransport>().mockResolvedValue(wire(data));
    const events = await collect(provider(send, {}, { baseUrl: defaultBaseUrl }));
    expect(events.map(({ payload }) => payload)).toEqual([
      { type: 'text.delta', text: 'Good ' },
      { type: 'text.delta', text: 'day 👋' },
      { type: 'response.completed', input_tokens: 11, output_tokens: 4, transport: 'streaming' },
    ]);
    expect(events.map(({ sequence }) => sequence)).toEqual([0, 1, 2]);
    expect(
      events.every((event) => event.generation === 3 && event.request_id === request.request_id),
    ).toBe(true);
    expect(JSON.parse(String(send.mock.calls[0]![1].body))).toMatchObject({
      store: false,
      max_completion_tokens: 4096,
      stream_options: { include_usage: true },
    });
  });

  it('accepts a nonstreaming reply without inventing usage or attaching a key when omitted', async () => {
    const send = vi.fn<FetchTransport>().mockResolvedValue(Response.json(completion));
    expect(
      (
        await collect(provider(send, {}, { streaming: false, apiKey: '', legacyTokenLimit: true }))
      ).map(({ payload }) => payload),
    ).toEqual([
      { type: 'text.delta', text: content },
      { type: 'response.completed', transport: 'json' },
    ]);
    const init = send.mock.calls[0]![1];
    expect(new Headers(init.headers).has('Authorization')).toBe(false);
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ stream: false, max_tokens: 4096 });
    expect(body).not.toHaveProperty('max_completion_tokens');
    expect(body).not.toHaveProperty('store');
  });

  it.each([
    [401, 'invalid_api_key', 'credential_unavailable'],
    [403, 'forbidden', 'credential_unavailable'],
    [429, 'insufficient_quota', 'quota_exceeded'],
    [429, 'credit_balance_exhausted', 'quota_exceeded'],
    [429, 'project_spend_limit_exceeded', 'quota_exceeded'],
    [429, 'organization_spend_limit_exceeded', 'quota_exceeded'],
    [429, 'organization_usage_limit_exceeded', 'quota_exceeded'],
    [429, 'rate_limit_exceeded', 'rate_limited'],
    [404, 'model_not_found', 'model_unavailable'],
    [400, 'unsupported_parameter', 'unsupported_request'],
    [400, 'context_length_exceeded', 'context_limit'],
    [200, 'context_length_exceeded', 'context_limit'],
  ])(
    'handles HTTP %s / %s without retrying or reflecting provider error text',
    async (status, code, expected) => {
      const send = vi
        .fn<FetchTransport>()
        .mockResolvedValue(Response.json({ error: { code, message: 'fixture-key' } }, { status }));
      const events = await collect(provider(send));
      expect(events.map(({ payload }) => payload)).toMatchObject([
        { type: 'response.failed', code: expected },
      ]);
      expect(JSON.stringify(events)).not.toContain('fixture-key');
      expect(send).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ['max_completion_tokens', 'Turn on Use legacy token limit'],
    ['max_tokens', 'Turn off Use legacy token limit'],
    ['stream', 'Check Stream replies'],
    ['fixture-key', 'Check the model and its streaming and token limit support'],
  ])(
    'suggests recovery for a rejected parameter without echoing the error',
    async (param, hint) => {
      const send = vi
        .fn<FetchTransport>()
        .mockResolvedValue(
          Response.json(
            { error: { code: 'unsupported_parameter', param, message: 'fixture-key' } },
            { status: 400 },
          ),
        );
      const result = await testConnection(provider(send), new AbortController().signal);
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'unsupported_request', message: expect.stringContaining(hint) },
      });
      expect(JSON.stringify(result)).not.toContain('fixture-key');
      expect(send).toHaveBeenCalledTimes(1);
    },
  );

  it('rejects redirects without attempting the destination', async () => {
    const send = vi
      .fn<FetchTransport>()
      .mockResolvedValue(Response.redirect('https://other.example/', 307));
    const events = await collect(provider(send));
    expect(events[0]?.payload).toMatchObject({
      type: 'response.failed',
      code: 'endpoint_redirected',
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('accepts a compatible stream that closes cleanly after the stop choice', async () => {
    const reply = 'The connection test worked successfully.';
    const data = sse(
      delta(reply),
      { choices: [{ index: 0, finish_reason: 'stop' }] },
      { choices: [], usage: { total_tokens: 20 } },
    );
    const result = await testConnection(
      provider(async () => wire(data)),
      new AbortController().signal,
    );
    expect(result).toEqual({ ok: true, value: { transport: 'streaming' } });
  });

  it('reads text and usage when OpenRouter repeats the stop choice in its usage frame', async () => {
    const reply = 'The connection test worked.';
    const stop = {
      choices: [
        {
          index: 0,
          finish_reason: 'stop',
          native_finish_reason: 'stop',
          delta: { role: 'assistant', content: '' },
        },
      ],
    };
    const data =
      ': OPENROUTER PROCESSING\r\n\r\n' +
      sse(
        { choices: [{ index: 0, delta: { reasoning: 'Deciding how to answer.', content: null } }] },
        delta(reply),
        stop,
        { ...stop, usage },
        '[DONE]',
      );
    const adapter = provider(
      async () => wire(data),
      {},
      { baseUrl: 'https://openrouter.ai/api/v1' },
    );
    expect(await testConnection(adapter, new AbortController().signal)).toEqual({
      ok: true,
      value: { input_tokens: 11, output_tokens: 4, transport: 'streaming' },
    });
    expect((await collect(adapter)).map(({ payload }) => payload)).toEqual([
      { type: 'text.delta', text: reply },
      { type: 'response.completed', input_tokens: 11, output_tokens: 4, transport: 'streaming' },
    ]);
  });

  it.each(['json', 'streaming'] as const)(
    'reads assistant text from a %s choice with a nonzero index',
    async (transport) => {
      const reply = 'The connection test worked.';
      const fields = { reasoning: 'Thinking about the prompt.', content: reply };
      const index = 2;
      const stop = { index, finish_reason: 'stop' };
      const send = async () =>
        transport === 'json'
          ? Response.json({ choices: [{ ...stop, message: fields }], usage })
          : wire(
              sse(
                { choices: [{ index, delta: { ...fields, content: null } }] },
                { choices: [{ index, delta: { content: 'The connection ' } }] },
                // The stop and text from a different choice must both be ignored.
                { choices: [{ index: 0, delta: { content: 'Other.' }, finish_reason: 'stop' }] },
                { choices: [{ index, delta: { content: 'test worked.' } }] },
                { choices: [stop], usage },
                '[DONE]',
              ),
            );
      const adapter = provider(send, {}, { baseUrl: 'https://openrouter.ai/api/v1' });
      const expected = { transport, input_tokens: 11, output_tokens: 4 };
      expect(await testConnection(adapter, new AbortController().signal)).toEqual({
        ok: true,
        value: expected,
      });
      const payloads = (await collect(adapter)).map(({ payload }) => payload);
      expect(payloads.at(-1)).toEqual({ type: 'response.completed', ...expected });
      expect(
        payloads
          .flatMap((payload) => (payload.type === 'text.delta' ? [payload.text] : []))
          .join(''),
      ).toBe(reply);
    },
  );

  it.each(['json', 'streaming'] as const)(
    'verifies a %s reply when the first choice has reasoning but no assistant text',
    async (transport) => {
      const reasoning = { role: 'assistant', reasoning: 'Deciding how to answer.', content: null };
      const reply = 'Hello! Your model is responding.';
      const send = async () =>
        transport === 'json'
          ? Response.json({
              choices: [
                { index: 0, message: reasoning, finish_reason: 'stop' },
                { index: 2, message: { content: reply }, finish_reason: 'stop' },
              ],
              usage,
            })
          : wire(
              sse(
                { choices: [{ index: 0, delta: reasoning }] },
                terminal,
                { choices: [{ index: 2, delta: { content: 'Hello! ' } }] },
                delta('Text from another choice.'),
                { choices: [{ index: 2, delta: { content: 'Your model is responding.' } }] },
                { choices: [{ index: 2, finish_reason: 'stop' }], usage },
                '[DONE]',
              ),
            );
      const adapter = provider(
        send,
        { maxTokens: testTokenLimit },
        { baseUrl: 'https://openrouter.ai/api/v1' },
      );
      const expected = { transport, input_tokens: 11, output_tokens: 4 };
      expect(await testConnection(adapter, new AbortController().signal)).toEqual({
        ok: true,
        value: expected,
      });
      const events = (await collect(adapter)).map(({ payload }) => payload);
      expect(events.at(-1)).toEqual({ type: 'response.completed', ...expected });
      expect(
        events
          .filter((event) => event.type === 'text.delta')
          .map((event) => event.text)
          .join(''),
      ).toBe(reply);
    },
  );

  it('accepts a final SSE marker without a trailing blank line', async () => {
    const data = sse(delta(content)) + `data: ${JSON.stringify(terminal)}`;
    expect((await collect(provider(async () => wire(data)))).at(-1)?.payload).toEqual({
      type: 'response.completed',
      transport: 'streaming',
    });
  });

  it.each(['json', 'streaming'] as const)(
    'verifies readable %s assistant text despite an unrelated malformed choice',
    async (transport) => {
      const reply = 'Bonjour, je suis là.';
      const malformed = { index: 'unavailable', message: null, delta: null };
      const reasoning = { reasoning: 'A greeting will do.', content: null };
      const stop = { index: 2, finish_reason: 'stop' };
      const adapter = provider(async () =>
        transport === 'json'
          ? Response.json({
              choices: [
                malformed,
                { ...stop, message: { content: reply } },
                { index: 0, message: reasoning },
              ],
              usage,
            })
          : wire(
              sse(
                {
                  choices: [
                    malformed,
                    { index: 0, delta: reasoning },
                    { index: 2, delta: { content: reply } },
                  ],
                },
                { choices: [stop], usage },
                '[DONE]',
              ),
            ),
      );
      expect(await testConnection(adapter, new AbortController().signal)).toEqual({
        ok: true,
        value: { transport, input_tokens: 11, output_tokens: 4 },
      });
      expect((await collect(adapter)).map(({ payload }) => payload)).toEqual([
        { type: 'text.delta', text: reply },
        { type: 'response.completed', transport, input_tokens: 11, output_tokens: 4 },
      ]);
    },
  );

  it('verifies a stream with assistant text on both sides of an early stop choice', async () => {
    const adapter = provider(async () =>
      wire(sse(delta('Good '), terminal, delta('morning.'), { choices: [], usage }, '[DONE]')),
    );
    expect(await testConnection(adapter, new AbortController().signal)).toEqual({
      ok: true,
      value: { transport: 'streaming', input_tokens: 11, output_tokens: 4 },
    });
    expect((await collect(adapter)).at(-1)?.payload).toMatchObject({
      type: 'response.failed',
      code: 'invalid_response',
    });
  });

  it.each(['json', 'streaming'] as const)(
    'verifies readable %s text with provider-specific finish metadata',
    async (transport) => {
      const content = 'Hello!';
      const finish = { index: 2, finish_reason: 'end_turn' };
      const adapter = provider(async () =>
        transport === 'json'
          ? Response.json({ choices: [{ ...finish, message: { content } }], usage })
          : wire(
              sse(
                terminal,
                { choices: [{ index: 2, delta: { content } }] },
                { choices: [finish] },
                { usage },
                '[DONE]',
              ),
            ),
      );
      expect(await testConnection(adapter, new AbortController().signal)).toEqual({
        ok: true,
        value: { transport, input_tokens: 11, output_tokens: 4 },
      });
      expect((await collect(adapter)).at(-1)?.payload).toMatchObject({
        type: 'response.failed',
        code: 'invalid_response',
      });
    },
  );

  it('accepts complete JSON text with optional metadata omitted or only partially reported', async () => {
    const reply = 'The connection test worked successfully.';
    const result = await testConnection(
      provider(async () =>
        Response.json({
          choices: [{ message: { role: 'assistant', content: reply, tool_calls: [] } }],
          usage: { total_tokens: 20 },
        }),
      ),
      new AbortController().signal,
    );
    expect(result).toEqual({ ok: true, value: { transport: 'json' } });
  });

  it.each(['json', 'streaming'] as const)(
    'uses assistant text from the primary %s choice and ignores reasoning',
    async (transport) => {
      const fields = {
        role: 'assistant',
        reasoning: 'Separate reasoning.',
        content: [
          { type: 'reasoning', text: 'Reasoning in a content block.' },
          { type: 'text', text: 'The connection test ' },
          { type: 'output_text', text: 'worked.' },
        ],
      };
      const choices = [
        { index: 1, finish_reason: 'stop', message: { content: 'Other choice.' } },
        { index: 0, finish_reason: 'stop', message: fields },
      ];
      const send = async () =>
        transport === 'json'
          ? Response.json({ choices })
          : wire(sse({ choices: [{ index: 0, delta: fields }] }, terminal, '[DONE]'));
      expect(await testConnection(provider(send), new AbortController().signal)).toEqual({
        ok: true,
        value: { transport },
      });
      const events = await collect(provider(send));
      expect(events.map(({ payload }) => payload)).toEqual([
        { type: 'text.delta', text: 'The connection test worked.' },
        { type: 'response.completed', transport },
      ]);
    },
  );

  it.each([
    ['<html>fixture-key</html>', 'text/html', 'returned an HTML page'],
    ['', 'application/json', 'response body was empty'],
    ['{broken', 'application/json', 'contained invalid JSON'],
    ['{"choices":[]}', 'application/json', 'contained no Chat Completions choice'],
    [
      JSON.stringify({
        choices: [{ finish_reason: 'stop', message: { reasoning: 'fixture-key', content: null } }],
      }),
      'application/json',
      'sent no assistant text',
    ],
  ])(
    'explains why an HTTP 200 response could not verify the connection',
    async (body, mime, detail) => {
      const result = await testConnection(
        provider(async () => new Response(body, { headers: { 'content-type': mime } })),
        new AbortController().signal,
      );
      expect(result).toMatchObject({ ok: false, error: { code: 'invalid_response' } });
      if (result.ok) throw new Error('Expected the check to fail');
      expect(result.error.message).toContain('Endpoint reached (HTTP 200).');
      expect(result.error.message).toContain(detail);
      expect(result.error.message).not.toContain('fixture-key');
    },
  );

  it.each(['json', 'streaming'])(
    'handles a numeric provider error inside a successful HTTP %s response',
    async (transport) => {
      const error = { error: { code: 429, message: 'fixture-key' } };
      const result = await testConnection(
        provider(async () =>
          transport === 'json' ? Response.json(error) : wire(sse(delta('Partial.'), error)),
        ),
        new AbortController().signal,
      );
      expect(result).toEqual({
        ok: false,
        error: {
          code: 'rate_limited',
          message: 'HTTP 200. The endpoint is rate limiting requests. Wait before trying again.',
        },
      });
    },
  );

  it('reports a provider error attached to a JSON choice with partial text', async () => {
    const response = Response.json({
      choices: [
        {
          finish_reason: 'error',
          message: { content: 'Partial text.' },
          error: { code: 504, message: 'fixture-key' },
        },
      ],
    });
    const result = await testConnection(
      provider(async () => response),
      new AbortController().signal,
    );
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'provider_timeout',
        message: 'HTTP 200. The provider reported a timeout while generating the reply.',
      },
    });
  });

  it('reports a failed finish reason even when the reply includes visible text', async () => {
    const response = Response.json({
      choices: [{ finish_reason: 'error', message: { content: 'Partial text.' } }],
    });
    const result = await testConnection(
      provider(async () => response),
      new AbortController().signal,
    );
    expect(result).toEqual({
      ok: false,
      error: {
        code: 'invalid_response',
        message:
          'Endpoint reached (HTTP 200). The provider reported an error while generating the reply.',
      },
    });
  });

  it.each([
    sse(delta('partial'), 'invalid JSON', '[DONE]'),
    sse({ choices: [{ delta: { tool_calls: [{}] } }] }, '[DONE]'),
    sse(delta('First reply.'), terminal, delta('Text after stop.'), '[DONE]'),
  ])('rejects interrupted, truncated, malformed, or non-text streams', async (data) => {
    const events = await collect(provider(async () => wire(data)));
    expect(events.at(-1)?.payload).toMatchObject({
      type: 'response.failed',
      code: 'invalid_response',
    });
    expect(events.some((event) => event.payload.type === 'response.completed')).toBe(false);
  });

  it.each([
    ['streaming', () => wire(sse(delta('Hi there.')))],
    ['streaming', () => wire(sse(delta('Hi there.'), '[DONE]'))],
    [
      'json',
      () =>
        Response.json({ choices: [{ message: { content: 'Hi there.' }, finish_reason: null }] }),
    ],
  ])(
    'verifies readable %s text without a stop choice while keeping normal generation strict',
    async (transport, response) => {
      const adapter = provider(async () => response());
      expect(await testConnection(adapter, new AbortController().signal)).toEqual({
        ok: true,
        value: { transport },
      });
      const events = await collect(adapter);
      expect(events.at(-1)?.payload).toMatchObject({
        type: 'response.failed',
        code: 'incomplete_reply',
      });
      expect(events.some((event) => event.payload.type === 'response.completed')).toBe(false);
    },
  );

  it('confirms probe reachability at the output cap without accepting capped text as a completed turn', async () => {
    const reply = 'The connection test worked successfully.';
    const json = { choices: [{ finish_reason: 'length', message: { content: reply } }], usage };
    const stream = sse(
      delta(reply),
      { choices: [{ finish_reason: 'length', delta: {} }] },
      { choices: [], usage },
      '[DONE]',
    );
    for (const [transport, response] of [
      ['json', () => Response.json(json)],
      ['streaming', () => wire(stream)],
    ] as const) {
      const result = await testConnection(
        provider(async () => response()),
        new AbortController().signal,
      );
      expect(result).toEqual({
        ok: true,
        value: { transport, input_tokens: 11, output_tokens: 4, reachedOutputLimit: true },
      });
      const events = await collect(provider(async () => response()));
      expect(events.at(-1)?.payload).toMatchObject({
        type: 'response.failed',
        code: 'reply_token_limit',
      });
      expect(events.some((event) => event.payload.type === 'response.completed')).toBe(false);
    }
  });

  it('does not verify a model that reached the cap without any text', async () => {
    const json = { choices: [{ finish_reason: 'length', message: { content: null } }] };
    const result = await testConnection(
      provider(async () => Response.json(json)),
      new AbortController().signal,
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'reply_token_limit',
        message:
          'Endpoint reached (HTTP 200). The model reached the output token limit before sending any assistant text.',
      },
    });
  });

  it('stops reading a slow body on cancellation and does not emit completion', async () => {
    let nativeSignal: AbortSignal | undefined;
    const send = vi.fn<FetchTransport>().mockImplementation(async (_url, init) => {
      nativeSignal = init.signal!;
      const response = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(sse(delta('First'))));
          nativeSignal!.addEventListener('abort', () => controller.error(new Error('cancelled')), {
            once: true,
          });
        },
      });
      return new Response(response, { headers: { 'content-type': 'text/event-stream' } });
    });
    const records: InferenceActivity[] = [];
    const dispose = bindInferenceActivity(() => (record) => records.push(record));
    try {
      const abort = new AbortController();
      const stream = provider(send).stream(request, abort.signal)[Symbol.asyncIterator]();
      expect((await stream.next()).value?.payload).toEqual({ type: 'text.delta', text: 'First' });
      abort.abort();
      expect((await stream.next()).done).toBe(true);
      expect(nativeSignal?.aborted).toBe(true);
      expect(records).toMatchObject([
        { outcome: 'cancelled', http_status: 200, transport: 'streaming' },
      ]);
      expect(records[0]).not.toHaveProperty('input_tokens');
      expect(JSON.stringify(records)).not.toContain('First');
    } finally {
      dispose();
    }
  });

  it('maps a timed-out request to a safe failure and does not retry', async () => {
    const send = vi.fn<FetchTransport>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener('abort', () => reject(new Error('transport internals')), {
            once: true,
          });
        }),
    );
    const events = await collect(provider(send, { timeoutMs: 5 }));
    expect(events.map(({ payload }) => payload)).toEqual([
      { type: 'response.failed', code: 'provider_timeout' },
    ]);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
