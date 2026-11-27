import { z } from 'zod';
import { appErrorCodes, modelPurposeSchema } from '@/domain/contracts';

export const inferenceActivityLimit = 100;
export const reportedTokenSchema = z.number().int().nonnegative().max(1_000_000_000);
export const inferenceActivitySchema = z.strictObject({
  purpose: modelPurposeSchema,
  started_at: z.iso.datetime(),
  elapsed_ms: z.number().int().nonnegative(),
  output_limit: z.number().int().positive().max(16384),
  outcome: z.enum(['completed', 'failed', 'cancelled']),
  code: z.enum(appErrorCodes).optional(),
  http_status: z.number().int().min(100).max(599).optional(),
  transport: z.enum(['json', 'streaming']).optional(),
  input_tokens: reportedTokenSchema.optional(),
  output_tokens: reportedTokenSchema.optional(),
});
export type InferenceActivity = z.infer<typeof inferenceActivitySchema>;

type ActivityRecorder = (activity: InferenceActivity) => void;
type BeginActivity = () => ActivityRecorder;
let binding: { begin: BeginActivity } | undefined;

export function bindInferenceActivity(begin: BeginActivity) {
  const current = { begin };
  binding = current;
  return () => {
    if (binding === current) binding = undefined;
  };
}

export function beginInferenceActivity(): ActivityRecorder | undefined {
  const current = binding;
  if (!current) return;
  try {
    const record = current.begin();
    return (activity) => {
      if (binding === current) record(activity);
    };
  } catch {
    return;
  }
}
