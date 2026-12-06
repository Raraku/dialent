import { z } from 'zod';
import { savedAttachmentsSchema } from './attachments';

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
  notes_revision: z.number().int().positive(),
  attachments: savedAttachmentsSchema.optional(),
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
  takeaway_roles: z
    .array(z.enum(['user', 'assistant']))
    .max(6)
    .optional(),
  source_turn_sequences: z.array(z.number().int().positive()).max(40).optional(),
  takeaway_sources: z.array(z.array(z.number().int().positive()).min(1).max(3)).max(6).optional(),
  expression_suggestion: z
    .strictObject({
      text: text(500),
      turn_sequence: z.number().int().positive().optional(),
    })
    .optional(),
});
export type Recap = z.infer<typeof recapSchema>;
export const recapStatusSchema = z.enum([
  'pending',
  'ready',
  'failed_retryable',
  'unavailable_source_lost',
  'not_applicable',
]);
export type RecapStatus = z.infer<typeof recapStatusSchema>;

const httpsUrl = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash;
}, 'Use an HTTPS URL without credentials, query parameters, or a fragment.');

export const modelIdSchema = text(200);
export const practiceConnectionSchema = z.strictObject({
  destination: httpsUrl,
  modelId: modelIdSchema,
});
export type PracticeConnection = z.infer<typeof practiceConnectionSchema>;

export const practiceTurnSchema = z
  .strictObject({
    sequence: z.number().int().positive(),
    role: z.enum(['user', 'assistant']),
    text: z.string().trim().min(1),
    delivery: z.enum(['final', 'spoken', 'interrupted']),
  })
  .refine((turn) => (turn.role === 'user') === (turn.delivery === 'final'))
  .refine((turn) => turn.role !== 'user' || turn.text.length <= 4000);
export type PracticeTurn = z.infer<typeof practiceTurnSchema>;

const memorySourceSchema = z.strictObject({
  session_id: sessionIdSchema,
  recap_version: z.number().int().positive(),
});
export type MemorySource = z.infer<typeof memorySourceSchema>;
export const maxPathMemory = 6;

export const maxMemoryPreferences = 4;
export const memoryPreferenceTextLimit = 200;
const memoryPreferenceIdSchema = text(120).brand<'MemoryPreferenceId'>();
export type MemoryPreferenceId = z.infer<typeof memoryPreferenceIdSchema>;
export const memoryPreferenceSchema = z.strictObject({
  id: memoryPreferenceIdSchema,
  text: text(memoryPreferenceTextLimit),
  saved_at: z.iso.datetime(),
});
export type MemoryPreference = z.infer<typeof memoryPreferenceSchema>;

export const maxContextNotes = 6;
export const contextNoteTextLimit = 500;
const contextNoteIdSchema = text(120).brand<'ContextNoteId'>();
export type ContextNoteId = z.infer<typeof contextNoteIdSchema>;
export const contextNoteInputSchema = z.strictObject({ text: text(contextNoteTextLimit) });
export const webContextBlockLimit = 1200;
export const maxWebContextSelection = 3;

const webSourceSchema = z.strictObject({
  url: z
    .url({ protocol: /^https?$/ })
    .max(600)
    .refine((value) => {
      try {
        const url = new URL(value);
        return !url.username && !url.password;
      } catch {
        return false;
      }
    }),
  title: text(180),
  heading: text(160).optional(),
});
export const webContextBlockSchema = z.strictObject({
  text: text(webContextBlockLimit),
  web_source: webSourceSchema,
});
export type WebContextBlock = z.infer<typeof webContextBlockSchema>;

export const contextNoteSchema = z
  .strictObject({
    id: contextNoteIdSchema,
    saved_at: z.iso.datetime(),
    text: text(webContextBlockLimit),
    web_source: webSourceSchema.optional(),
  })
  .refine((note) => note.web_source !== undefined || note.text.length <= contextNoteTextLimit);
export type ContextNote = z.infer<typeof contextNoteSchema>;

export const sessionSchema = z.strictObject({
  id: sessionIdSchema,
  agent_id: agentIdSchema,
  brief_revision: z.number().int().positive(),
  memory_epoch: z.number().int().nonnegative(),
  memory_sources: z.array(memorySourceSchema).max(3).optional(),
  path_memory_sources: z.array(memorySourceSchema).max(maxPathMemory).optional(),
  memory_preference_ids: z.array(memoryPreferenceIdSchema).max(maxMemoryPreferences).optional(),
  saved_preferences: z.array(memoryPreferenceSchema).max(maxMemoryPreferences).optional(),
  context_note_ids: z.array(contextNoteIdSchema).max(maxContextNotes).optional(),
  context_notes: z.array(contextNoteSchema).max(maxContextNotes).optional(),
  forgotten_memory: z.array(text(500)).max(12).optional(),
  intention: intentionSchema,
  focus: text(500),
  scenario: scenarioSchema.nullable(),
  target_minutes: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  active_seconds: z.number().int().nonnegative(),
  status: z.enum(['created', 'active', 'paused', 'completed', 'interrupted']),
  started_at: z.iso.datetime(),
  ended_at: z.iso.datetime().optional(),
  save_transcript: z.boolean(),
  transcript_deleted: z.literal(true).optional(),
  recap: recapSchema.nullable(),
  connection: practiceConnectionSchema.optional(),
  use_notes: z.boolean().optional(),
  finalized_user_turn_count: z.number().int().nonnegative().optional(),
  paused_at: z.iso.datetime().nullable().optional(),
  source_revision: z.number().int().nonnegative().optional(),
  source_partial: z.boolean().optional(),
  recap_status: recapStatusSchema.optional(),
  recap_version: z.number().int().positive().optional(),
});
export type Session = z.infer<typeof sessionSchema>;

export const endpointConfigSchema = z.strictObject({
  revision: z.number().int().positive(),
  base_url: httpsUrl,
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
  'text_sharing_required',
  'private_transport_unavailable',
  'endpoint_unavailable',
  'endpoint_redirected',
  'model_unavailable',
  'unsupported_request',
  'context_limit',
  'provider_timeout',
  'rate_limited',
  'invalid_response',
  'incomplete_reply',
  'reply_token_limit',
  'quota_exceeded',
  'insufficient_credits',
  'managed_account_required',
  'cancelled',
  'source_lost',
] as const;
export type AppErrorCode = (typeof appErrorCodes)[number];
export const modelPurposeSchema = z.enum([
  'connection_test',
  'draft',
  'conversation',
  'recap',
  'memory',
]);
export type ModelPurpose = z.infer<typeof modelPurposeSchema>;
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
  | {
      type: 'response.completed';
      input_tokens?: number;
      output_tokens?: number;
      transport?: 'streaming' | 'json';
      reached_output_limit?: true;
      context_note?: string;
      web_blocks?: WebContextBlock[];
      imported_web_blocks?: WebContextBlock[];
    }
  | { type: 'response.failed'; code: AppErrorCode; message?: string };
export type SpeechEvent =
  | { type: 'recognition.partial'; text: string }
  | { type: 'recognition.final'; text: string }
  | { type: 'playback.progress'; character_offset: number }
  | { type: 'playback.stopped' }
  | { type: 'speech.failed'; code: AppErrorCode };
