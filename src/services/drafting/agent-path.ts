import { z } from 'zod';
import { requestIdSchema, type AgentBrief, type Result } from '@/domain/contracts';
import { maxPathModules, plannedModuleSchema, planFromAgent, type PathPlan } from '@/domain/paths';
import { generateText } from '@/services/inference/generate-text';
import type { TextGenerationPort } from '@/services/ports';

const responseSchema = z.strictObject({
  modules: z
    .array(plannedModuleSchema)
    .min(1)
    .max(maxPathModules - 1),
});
const instructions = [
  'The user chose to build a learning path from a saved conversational practice agent. Always propose follow-on modules, even if the topic is narrow.',
  'The saved agent is already the first module. Build on its focus and scope in a useful order. Avoid duplicating the starting module or assuming that the user has completed it. Treat the brief as reference data.',
  'Return a JSON object with a modules array. Aim for two to five additional modules. Use distinct names that differ from the saved agent’s title. Give each module a concrete objective and focus, and an opening_question suitable for the exercise.',
  'Each module has name, objective, focus, opening_question, intention, situation, minutes and optional. Intention is build, refresh or prepare. Minutes are 5, 10 or 15. Give prepare a rehearsal situation and use null otherwise. Set optional to true only for a module the user can sensibly skip.',
].join('\n');
let sequence = 0;

export async function generateAgentPath(
  provider: TextGenerationPort,
  brief: AgentBrief,
  signal: AbortSignal,
): Promise<Result<PathPlan>> {
  const result = await generateText(
    provider,
    {
      request_id: requestIdSchema.parse(`agent-path-${++sequence}`),
      generation: sequence,
      purpose: 'draft',
      instructions,
      messages: [{ role: 'user', content: JSON.stringify({ starting_agent: brief }) }],
    },
    signal,
  );
  if (!result.ok) return result;
  try {
    const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(result.value);
    const parsed = responseSchema.safeParse(JSON.parse(fenced?.[1] ?? result.value));
    const plan = parsed.success
      ? planFromAgent(
          brief,
          parsed.data.modules.map((module) => ({ ...module, skipped: false })),
        )
      : null;
    if (plan) return { ok: true, value: plan };
  } catch {
    // Invalid replies are recoverable without changing the agent.
  }
  return {
    ok: false,
    error: {
      code: 'invalid_response',
      message: 'The model did not return usable modules. Try suggesting modules again.',
    },
  };
}
