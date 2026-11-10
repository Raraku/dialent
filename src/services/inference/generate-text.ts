import type { Result } from '@/domain/contracts';
import type { ModelRequest, TextGenerationPort } from '@/services/ports';
import { modelErrorMessage } from './openai-compatible';

export async function generateText(
  provider: TextGenerationPort,
  request: ModelRequest,
  signal: AbortSignal,
  maxCharacters: number,
): Promise<Result<string>> {
  let text = '';
  let sequence = 0;
  try {
    for await (const event of provider.stream(request, signal)) {
      if (signal.aborted) break;
      if (event.request_id !== request.request_id || event.generation !== request.generation)
        continue;
      if (event.sequence !== sequence++) break;
      const { payload } = event;
      if (payload.type === 'response.failed')
        return {
          ok: false,
          error: {
            code: payload.code,
            message: payload.message ?? modelErrorMessage(payload.code),
          },
        };
      if (payload.type === 'response.completed') {
        if (text.trim()) return { ok: true, value: text.trim() };
        break;
      }
      text += payload.text;
      if (text.length > maxCharacters) break;
    }
  } catch {
    // Return a content-free error even if a provider throws instead of sending a terminal event.
  }
  return signal.aborted
    ? { ok: false, error: { code: 'cancelled', message: 'Request cancelled.' } }
    : {
        ok: false,
        error: {
          code: 'invalid_response',
          message: 'The endpoint did not return a complete reply.',
        },
      };
}
