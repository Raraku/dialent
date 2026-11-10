import { agentBriefSchema, type Agent, type AgentBrief, type Result } from '@/domain/contracts';

export type BriefChange = { label: string; before: string; after: string };
export function describeBriefChanges(before: AgentBrief, after: AgentBrief): BriefChange[] {
  const fields = [
    ['Name', before.name, after.name],
    ['Knowledge area', before.knowledge_area, after.knowledge_area],
    ['Purpose', before.primary_objective, after.primary_objective],
    ['Starting point', before.starting_point, after.starting_point],
    ['Topics to include', before.scope.include.join('\n'), after.scope.include.join('\n')],
    ['Topics to leave out', before.scope.exclude.join('\n'), after.scope.exclude.join('\n')],
    ['Approach', before.approach.preferences.join('\n'), after.approach.preferences.join('\n')],
    ['Default intention', before.default_intention, after.default_intention],
    ['Preparation situation', before.scenario?.situation, after.scenario?.situation],
    ['Audience', before.scenario?.audience, after.scenario?.audience],
    ['Partner role', before.scenario?.ai_role, after.scenario?.ai_role],
    ['Position', before.scenario?.position, after.scenario?.position],
    ['Event date', before.scenario?.event_date, after.scenario?.event_date],
    ['First focus', before.first_conversation.focus, after.first_conversation.focus],
    [
      'Example opening',
      before.first_conversation.opening_question,
      after.first_conversation.opening_question,
    ],
  ] as const;
  return fields
    .filter(([, a, b]) => (a ?? '') !== (b ?? ''))
    .map(([label, a, b]) => ({ label, before: a ?? '', after: b ?? '' }));
}
export function changesPurpose(before: AgentBrief, after: AgentBrief) {
  return (
    before.knowledge_area !== after.knowledge_area ||
    before.primary_objective !== after.primary_objective
  );
}
export function reviseAgent(
  agent: Agent,
  expectedRevision: number,
  candidate: unknown,
): Result<Agent> {
  if (agent.revision !== expectedRevision)
    return {
      ok: false,
      error: {
        code: 'revision_conflict',
        message:
          'This agent changed while you were editing. Close the editor and review the current brief.',
      },
    };
  const parsed = agentBriefSchema.safeParse(candidate);
  if (!parsed.success)
    return {
      ok: false,
      error: {
        code: 'invalid_input',
        message: 'Check the required fields and their length limits.',
      },
    };
  const material = changesPurpose(agent.brief, parsed.data);
  return {
    ok: true,
    value: {
      ...agent,
      brief: parsed.data,
      revision: agent.revision + 1,
      memory_epoch: agent.memory_epoch + (material ? 1 : 0),
    },
  };
}
