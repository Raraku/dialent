import { requestIdSchema, type Result } from '@/domain/contracts';
import type { TextGenerationPort } from '@/services/ports';
import { modelErrorMessage } from './openai-compatible';

type CheckResult = {
  input_tokens?: number;
  output_tokens?: number;
  transport?: 'streaming' | 'json';
  reachedOutputLimit?: true;
};
let nextCheck = 0;

export async function testConnection(
  provider: TextGenerationPort,
  signal: AbortSignal,
): Promise<Result<CheckResult>> {
  const request_id = requestIdSchema.parse(`endpoint-check-${++nextCheck}`);
  const generation = nextCheck;
  let hasText = false;
  let sequence = -1;
  for await (const event of provider.stream(
    {
      request_id,
      generation,
      purpose: 'connection_test',
      instructions: 'Answer in plain text.',
      messages: [{ role: 'user', content: 'Say hello.' }],
    },
    signal,
  )) {
    if (signal.aborted) break;
    if (
      event.request_id !== request_id ||
      event.generation !== generation ||
      event.sequence <= sequence
    )
      continue;
    sequence = event.sequence;
    if (event.payload.type === 'text.delta' && event.payload.text.trim()) hasText = true;
    if (event.payload.type === 'response.failed') {
      return {
        ok: false,
        error: {
          code: event.payload.code,
          message: event.payload.message ?? modelErrorMessage(event.payload.code),
        },
      };
    }
    if (event.payload.type === 'response.completed' && hasText) {
      const { input_tokens, output_tokens, transport, reached_output_limit } = event.payload;
      return {
        ok: true,
        value: {
          ...(input_tokens !== undefined ? { input_tokens } : {}),
          ...(output_tokens !== undefined ? { output_tokens } : {}),
          ...(transport !== undefined ? { transport } : {}),
          ...(reached_output_limit ? { reachedOutputLimit: true } : {}),
        },
      };
    }
  }
  return signal.aborted
    ? { ok: false, error: { code: 'cancelled', message: 'Connection test cancelled.' } }
    : {
        ok: false,
        error: { code: 'invalid_response', message: modelErrorMessage('invalid_response') },
      };
}
