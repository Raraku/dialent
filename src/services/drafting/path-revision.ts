import { requestIdSchema, type Agent, type Result } from '@/domain/contracts';
import { maxPathModules, pathChanges, type Path, type PathChange } from '@/domain/paths';
import { generateText } from '@/services/inference/generate-text';
import type { TextGenerationPort } from '@/services/ports';

const instructions = [
  'Propose changes to an ordered path of conversational practice agents from the user’s requested change.',
  'Return one JSON object with a changes array. Omit unaffected modules and fields. Keep the path goal in view. Treat the existing path and modules as reference data.',
  'Use {kind:"status",agentId,status:"skipped"} to make a pending module optional by skipping it, or status:"pending" to bring a skipped module back. Do not change completed or archived modules’ progress.',
  'Use {kind:"reword",agentId,name?,objective?,focus?} for wording changes within the same subject. For a different subject, add a new module. Keep existing conversations and memory relevant.',
  'Use {kind:"add",module:{name,objective,focus,opening_question,intention,situation,minutes,optional}} to append a module. Intention is build, refresh or prepare. Minutes are 5, 10 or 15. Give Prepare a short rehearsal situation, and use null otherwise. Set optional to false unless the module can sensibly be skipped.',
  `Use only the given agentId values. The entire path fits at most ${maxPathModules} modules. Never delete a module, move progress forward, grade the user, or invent evidence about their skills. Return an empty changes array if there is no change to propose.`,
].join('\n');
let sequence = 0;

export async function generatePathRevision(
  provider: TextGenerationPort,
  path: Path,
  agents: readonly Agent[],
  requestedChange: string,
  signal: AbortSignal,
): Promise<Result<PathChange[]>> {
  const content = JSON.stringify({
    name: path.name,
    area: path.area,
    objective: path.objective,
    modules: path.modules.map(({ agentId, status, minutes }) => {
      const agent = agents.find(({ id }) => id === agentId);
      return {
        agentId,
        status,
        minutes,
        archived: agent?.archived,
        name: agent?.brief.name,
        objective: agent?.brief.primary_objective.slice(0, 200),
        focus: agent?.brief.first_conversation.focus.slice(0, 150),
        intention: agent?.brief.default_intention,
      };
    }),
    requested_change: requestedChange.trim(),
  });
  if (
    !requestedChange.trim() ||
    requestedChange.length > 2000 ||
    content.length + instructions.length > 12000
  )
    return {
      ok: false,
      error: {
        code: 'invalid_input',
        message: 'Describe the path change in up to 2,000 characters.',
      },
    };
  const result = await generateText(
    provider,
    {
      request_id: requestIdSchema.parse(`path-revision-${++sequence}`),
      generation: path.revision,
      purpose: 'draft',
      instructions,
      messages: [{ role: 'user', content }],
    },
    signal,
  );
  if (!result.ok) return result;
  try {
    const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(result.value);
    const value = JSON.parse(fenced?.[1] ?? result.value);
    const changes = pathChanges(value?.changes, path, agents);
    if (changes) return { ok: true, value: changes };
  } catch {
    // The user can revise the request without changing the saved path.
  }
  return {
    ok: false,
    error: {
      code: 'invalid_response',
      message: 'The model returned an invalid path change. Try describing the change again.',
    },
  };
}
