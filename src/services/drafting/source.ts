import type { Agent, DraftSummary } from '@/domain/contracts';
import { matchesEditDraft, type EditDraftVersion } from '@/domain/agent-edit';
import type { PreviewSnapshot } from '@/preview/model';
import { matchesPathVersion, type PathVersion } from '@/domain/paths';

export type DraftRequestSource =
  | { kind: 'creation'; draft: Pick<DraftSummary, 'id' | 'revision'> }
  | { kind: 'edit'; agent: Pick<Agent, 'id' | 'revision'>; draft: EditDraftVersion | null }
  | { kind: 'path'; path: PathVersion };

export function draftSourceIsCurrent(snapshot: PreviewSnapshot, source: DraftRequestSource) {
  if (snapshot.resetPending) return false;
  if (source.kind === 'creation')
    return snapshot.drafts.some(
      (draft) => draft.id === source.draft.id && draft.revision === source.draft.revision,
    );
  if (source.kind === 'path') {
    const path = snapshot.paths.find(({ id }) => id === source.path.id);
    return Boolean(path && matchesPathVersion(path, snapshot.agents, source.path));
  }
  const agent = snapshot.agents.find((item) => item.id === source.agent.id);
  if (!agent || agent.archived || agent.revision !== source.agent.revision) return false;
  const edit = snapshot.agentEdits[agent.id];
  return source.draft ? matchesEditDraft(edit, source.draft) : !edit;
}
