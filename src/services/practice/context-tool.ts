import { contextNoteInputSchema, contextNoteTextLimit } from '@/domain/contracts';

export const contextToolName = 'save_context';
export const contextToolDefinition = {
  type: 'function',
  function: {
    name: contextToolName,
    description:
      'Save one short note in this agent’s local memory. Use only for an explicit save request in the latest user turn. Write new material if the user asks you to create and save it. Keep the note grounded in the conversation or a document the user cites. Ask what to save if unclear.',
    parameters: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: `The note, up to ${contextNoteTextLimit} characters.`,
        },
      },
      required: ['text'],
      additionalProperties: false,
    },
  },
} as const;

export function isContextSaveRequest(text: string) {
  const prefix =
    /^(?:(?:please,?|(?:can|could|would|will) you|I want you to|I['’]d like you to)\s+)*/i;
  const request = text.trim().replace(prefix, '');
  const remember = /^(?:remember\s+\S+|(?:make|take) a note of\b)/i;
  const recall = /^remember\s+(?:when|how|why|what)\b/i;
  const save =
    /^(?:save|keep|store)\b[\s\S]*\b(?:for (?:later|next time|future conversations)|(?:to|in) (?:your|the agent['’]s) (?:memory|context))\b/i;
  const createAndSave =
    /^(?:create|draft|write|make)\b[\s\S]+\b(?:and|then)\s+(?:save|keep|store)\s+(?:it|this|that)\b/i;
  return (
    (remember.test(request) && !recall.test(request)) ||
    save.test(request) ||
    createAndSave.test(request)
  );
}

export function parseContextToolArguments(args: string) {
  try {
    const parsed = contextNoteInputSchema.safeParse(JSON.parse(args));
    return parsed.success ? parsed.data.text : null;
  } catch {
    return null;
  }
}

export function webContextSaveRequest(text: string): 'search' | 'recent' | undefined {
  const request = text
    .trim()
    .replace(
      /^(?:(?:please,?|(?:can|could|would|will) you|I want you to|I['’]d like you to)\s+)*/iu,
      '',
    );
  if (/\b(?:do not|don['’]t|never)\s+(?:save|store|keep|import|remember)\b/iu.test(request)) return;
  const lookUp = /^(?:search|look up|find|research|look for|browse)\b/iu;
  const subsequentSave =
    /(?:\b(?:and|then|afterwards)|,)\s+(?:then\s+)?(?:please\s+)?(?:save|store|keep|import|remember)\b(?!\s+(?:me|us|time|money)\b)/iu;
  if (lookUp.test(request) && subsequentSave.test(request)) return 'search';
  if (/^remember\s+that\b/iu.test(request)) return;
  if (
    /^(?:save|store|keep|import|remember)\b[\s\S]*\b(?:(?:search|web)\s+(?:results|sources|excerpts)|(?:those|these|the)\s+(?:results|sources|source blocks)|(?:those|these)\s+(?:excerpts|sections|pages))\b/iu.test(
      request,
    )
  )
    return 'recent';
}
