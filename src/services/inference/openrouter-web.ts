export const openRouterBaseUrl = 'https://openrouter.ai/api/v1';

export const openRouterWebRequest = {
  tools: [
    {
      type: 'openrouter:web_search',
      parameters: { engine: 'exa', max_uses: 1, max_results: 3, max_characters: 600 },
    },
    {
      type: 'openrouter:web_fetch',
      parameters: { engine: 'openrouter', max_uses: 1, max_content_tokens: 1200 },
    },
  ],
  stop_server_tools_when: [{ type: 'step_count_is', step_count: 2 }],
} as const;
