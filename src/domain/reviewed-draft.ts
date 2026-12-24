import { agentBriefSchema, type AgentBrief } from './contracts';
import { blockingField, type DraftDetails } from './draft-guidance';
import { makePreviewBrief } from '@/fixtures/goals';

/** Review and publication resolve the same stored revision to the same brief. */
export function reviewedDraftBrief(goal: string, details?: DraftDetails): AgentBrief | null {
  if (!details || blockingField(details)) return null;
  const fallback = makePreviewBrief({ ...details, goal: details.objective ?? goal });
  const candidate = details.guidance?.candidate;
  const changedArea =
    candidate?.knowledge_area != null && candidate.knowledge_area !== details.area.trim();
  const brief = candidate
    ? {
        ...candidate,
        name: details.name?.trim() || (changedArea ? null : candidate.name) || fallback.name,
        knowledge_area: fallback.knowledge_area,
        primary_objective: fallback.primary_objective,
        starting_point: changedArea ? null : candidate.starting_point,
        scope: changedArea ? fallback.scope : candidate.scope,
        scenario: changedArea ? null : candidate.scenario,
        default_intention: details.intention,
        approach:
          details.edits?.includes('approach') || !candidate.approach.preferences.length
            ? fallback.approach
            : candidate.approach,
        first_conversation: changedArea
          ? fallback.first_conversation
          : {
              focus: candidate.first_conversation.focus ?? fallback.first_conversation.focus,
              opening_question:
                candidate.first_conversation.opening_question ??
                fallback.first_conversation.opening_question,
            },
      }
    : { ...fallback, name: details.name?.trim() || fallback.name };
  const parsed = agentBriefSchema.safeParse({
    ...brief,
    first_conversation: {
      ...brief.first_conversation,
      focus: details.focus?.trim() || brief.first_conversation.focus,
    },
  });
  return parsed.success ? parsed.data : null;
}
