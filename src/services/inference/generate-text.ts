import {
  contextNoteInputSchema,
  maxWebContextSelection,
  webContextBlockSchema,
  type Result,
  type WebContextBlock,
} from '@/domain/contracts';
import type { PracticeVisual } from '@/domain/practice-visual';
import { z } from 'zod';
import { maxWebContextCandidates } from '@/services/search/web-context';
import type { ModelRequest, TextGenerationPort } from '@/services/ports';
import { readVisualReply } from '@/services/practice/visual-reply';
import { modelErrorMessage } from './openai-compatible';

export async function generateText(
  provider: TextGenerationPort,
  request: ModelRequest,
  signal: AbortSignal,
): Promise<Result<string>> {
  const reply = await generateReply(provider, request, signal);
  if (!reply.ok) return reply;
  if ('text' in reply.value) return { ok: true, value: reply.value.text };
  return incompleteReply;
}

const incompleteReply = {
  ok: false,
  error: { code: 'invalid_response', message: 'The endpoint did not return a complete reply.' },
} as const;

type GeneratedReply =
  | { text: string; webBlocks?: WebContextBlock[]; visual?: PracticeVisual }
  | { contextNote: string }
  | { importedWebBlocks: WebContextBlock[]; webBlocks?: WebContextBlock[] };
const importSchema = z.array(webContextBlockSchema).min(1).max(maxWebContextSelection);
const recentSchema = z.array(webContextBlockSchema).max(maxWebContextCandidates);

export async function generateReply(
  provider: TextGenerationPort,
  request: ModelRequest,
  signal: AbortSignal,
): Promise<Result<GeneratedReply>> {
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
        const recent = recentSchema.safeParse(payload.web_blocks);
        const webBlocks =
          request.purpose === 'conversation' && recent.success ? { webBlocks: recent.data } : {};
        if (payload.imported_web_blocks !== undefined) {
          const parsed = importSchema.safeParse(payload.imported_web_blocks);
          if (request.purpose === 'conversation' && request.webContextImport && parsed.success)
            return { ok: true, value: { importedWebBlocks: parsed.data, ...webBlocks } };
          break;
        }
        if (payload.context_note !== undefined) {
          const note = contextNoteInputSchema.safeParse({ text: payload.context_note });
          if (request.purpose === 'conversation' && request.offerContextTool && note.success)
            return { ok: true, value: { contextNote: note.data.text } };
          break;
        }
        if (text.trim()) {
          const reply =
            request.purpose === 'conversation' && request.practiceVisual
              ? readVisualReply(text)
              : { text: text.trim() };
          return { ok: true, value: { ...reply, ...webBlocks } };
        }
        break;
      }
      text += payload.text;
    }
  } catch {
    // Return a content-free error even if a provider throws instead of sending a terminal event.
  }
  return signal.aborted
    ? { ok: false, error: { code: 'cancelled', message: 'Request cancelled.' } }
    : incompleteReply;
}
