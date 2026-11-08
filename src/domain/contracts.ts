import { z } from 'zod';

const text = (max: number) => z.string().trim().min(1).max(max);
export const intentionSchema = z.enum(['build', 'refresh', 'prepare']);
export type Intention = z.infer<typeof intentionSchema>;
export const agentIdSchema = text(120).brand<'AgentId'>();
export const sessionIdSchema = text(120).brand<'SessionId'>();
export const draftIdSchema = text(120).brand<'DraftId'>();
export const requestIdSchema = text(120).brand<'RequestId'>();
export const operationIdSchema = text(120).brand<'OperationId'>();
export type AgentId = z.infer<typeof agentIdSchema>;
export type SessionId = z.infer<typeof sessionIdSchema>;
export type DraftId = z.infer<typeof draftIdSchema>;
export type RequestId = z.infer<typeof requestIdSchema>;
export type OperationId = z.infer<typeof operationIdSchema>;

export const scenarioSchema = z.strictObject({
  situation: text(1000),
  audience: text(500).nullable(),
  ai_role: text(500).nullable(),
  position: text(500).nullable(),
  event_date: z.iso.date().nullable(),
});

export const agentBriefSchema = z.strictObject({
  schema_version: z.literal(1),
  name: text(120),
  knowledge_area: text(500),
  primary_objective: text(2000),
  starting_point: text(1000).nullable(),
  scope: z.strictObject({
    include: z.array(text(200)).max(8),
    exclude: z.array(text(200)).max(6),
  }),
  approach: z.strictObject({ preferences: z.array(text(200)).max(6) }),
  default_intention: intentionSchema,
  scenario: scenarioSchema.nullable(),
  first_conversation: z.strictObject({
    focus: text(500),
    opening_question: text(500),
  }),
});
export type AgentBrief = z.infer<typeof agentBriefSchema>;

export const agentSchema = z.strictObject({
  id: agentIdSchema,
  revision: z.number().int().positive(),
  brief: agentBriefSchema,
  notes: z.string().max(20_000),
  archived: z.boolean(),
  memory_epoch: z.number().int().nonnegative(),
  last_discussed_at: z.iso.datetime().nullable(),
});
export type Agent = z.infer<typeof agentSchema>;

export const draftSummarySchema = z.strictObject({
  id: draftIdSchema,
  revision: z.number().int().positive(),
  opening_goal: text(4000),
  updated_at: z.iso.datetime(),
});
export type DraftSummary = z.infer<typeof draftSummarySchema>;

export const recapSchema = z.strictObject({
  covered: z.array(text(500)).max(8),
  takeaways: z.array(text(1000)).max(6),
  revisit_questions: z.array(text(500)).max(4),
  next_conversation: text(500),
  coverage: z.enum(['complete', 'partial']),
  evidence_mode: z.enum(['retained_turns', 'validated_ephemeral', 'source_deleted']),
});
export type Recap = z.infer<typeof recapSchema>;

export const sessionSchema = z.strictObject({
  id: sessionIdSchema,
  agent_id: agentIdSchema,
  brief_revision: z.number().int().positive(),
  memory_epoch: z.number().int().nonnegative(),
  intention: intentionSchema,
  focus: text(500),
  scenario: scenarioSchema.nullable(),
  target_minutes: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  active_seconds: z.number().int().nonnegative(),
  status: z.enum(['created', 'active', 'paused', 'completed', 'interrupted']),
  started_at: z.iso.datetime(),
  save_transcript: z.boolean(),
  recap: recapSchema.nullable(),
});
export type Session = z.infer<typeof sessionSchema>;

export const endpointConfigSchema = z.strictObject({
  revision: z.number().int().positive(),
  base_url: z.url().refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
  }, 'Use an HTTPS base URL without credentials, query parameters, or a fragment.'),
  model_id: text(200),
  credential_ref: text(200).nullable(),
  validation_state: z.enum(['untested', 'valid', 'invalid']),
});
export type EndpointConfig = z.infer<typeof endpointConfigSchema>;

export const appErrorCodes = [
  'not_found',
  'invalid_input',
  'revision_conflict',
  'interaction_busy',
  'storage_unavailable',
  'credential_unavailable',
  'endpoint_unavailable',
  'quota_exceeded',
  'cancelled',
  'source_lost',
] as const;
export type AppErrorCode = (typeof appErrorCodes)[number];
export type Result<T> =
  { ok: true; value: T } | { ok: false; error: { code: AppErrorCode; message: string } };

export type EventEnvelope<T> = {
  request_id: RequestId;
  generation: number;
  sequence: number;
  payload: T;
};
export type ModelEvent =
  | { type: 'text.delta'; text: string }
  | { type: 'response.completed'; input_tokens?: number; output_tokens?: number }
  | { type: 'response.failed'; code: AppErrorCode };
export type SpeechEvent =
  | { type: 'recognition.partial'; text: string }
  | { type: 'recognition.final'; text: string }
  | { type: 'playback.progress'; character_offset: number }
  | { type: 'playback.stopped' }
  | { type: 'speech.failed'; code: AppErrorCode };
