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
