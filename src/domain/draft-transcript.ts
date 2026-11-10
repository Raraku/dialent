import { z } from 'zod';

export const maxDraftTranscriptMessages = 64;
export const draftMessageSchema = z.strictObject({
  kind: z.enum(['goal', 'answer', 'choice', 'question']),
  text: z.string().trim().min(1).max(4000),
});
export const draftTranscriptSchema = z.array(draftMessageSchema).max(maxDraftTranscriptMessages);
export type DraftMessage = z.infer<typeof draftMessageSchema>;
