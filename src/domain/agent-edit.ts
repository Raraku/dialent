import { z } from 'zod';
import { agentBriefSchema, draftIdSchema, modelIdSchema } from './contracts';
import { fieldOriginsSchema } from './brief-revision';

export const agentEditDraftSchema = z.strictObject({
  id: draftIdSchema,
  baseRevision: z.number().int().positive(),
  revision: z.number().int().positive(),
  brief: agentBriefSchema,
  updatedAt: z.iso.datetime(),
  draftingModel: modelIdSchema.optional(),
  fieldOrigins: fieldOriginsSchema.optional(),
});
export type AgentEditDraft = z.infer<typeof agentEditDraftSchema>;
export type EditDraftVersion = Pick<AgentEditDraft, 'id' | 'revision'>;

export function matchesEditDraft(
  saved: AgentEditDraft | undefined,
  expected: EditDraftVersion,
): saved is AgentEditDraft {
  return saved?.id === expected.id && saved.revision === expected.revision;
}
