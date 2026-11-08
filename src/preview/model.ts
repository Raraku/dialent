import {
  agentIdSchema,
  draftSummarySchema,
  sessionIdSchema,
  type Agent,
  type AgentBrief,
  type AgentId,
  type DraftSummary,
  type Intention,
  type Result,
  type Session,
  type SessionId,
} from '@/domain/contracts';
import { fixtureAgents, fixtureDrafts, fixtureSessions } from '@/fixtures/data';
import { changesPurpose, revisePreviewAgent } from './edits';

export type PreviewDraft = DraftSummary & { notes: string };
export type PreviewSnapshot = {
  agents: Agent[];
  sessions: Session[];
  drafts: PreviewDraft[];
  activeSession: Session | null;
  transcriptDefault: boolean;
  briefRevisions: Record<string, AgentBrief>;
};
export type BriefEditMode = 'update' | 'new_agent' | 'repurpose';
export function createPreviewStore() {
  const initial = (): PreviewSnapshot => ({
    agents: [...fixtureAgents],
    sessions: [...fixtureSessions],
    drafts: fixtureDrafts.map((draft) => ({ ...draft, notes: '' })),
    activeSession: null,
    transcriptDefault: false,
    briefRevisions: Object.fromEntries(
      fixtureAgents.map((agent) => [`${agent.id}:${agent.revision}`, agent.brief]),
    ),
  });
  let state = initial();
  let nextId = 0;
  const listeners = new Set<() => void>();
  const commit = (next: PreviewSnapshot) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const busy = (agentId?: AgentId) =>
    state.activeSession !== null &&
    ['created', 'active', 'paused'].includes(state.activeSession.status) &&
    (!agentId || state.activeSession.agent_id === agentId);
  return {
    getSnapshot: () => state,
    briefForSession: (session: Session) =>
      state.briefRevisions[`${session.agent_id}:${session.brief_revision}`] ?? null,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    saveGoal(goal: string, notes = '', draftId?: string): Result<PreviewDraft> {
      const previous = state.drafts.find((draft) => draft.id === draftId);
      const parsed = draftSummarySchema.safeParse({
        id: previous?.id ?? `draft-preview-${++nextId}`,
        revision: (previous?.revision ?? 0) + 1,
        opening_goal: goal,
        updated_at: new Date().toISOString(),
      });
      if (!parsed.success || notes.length > 20_000)
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: 'Add a goal and keep notes within 20,000 characters.',
          },
        };
      const draft = { ...parsed.data, notes };
      commit({ ...state, drafts: [...state.drafts.filter((item) => item.id !== draft.id), draft] });
      return { ok: true, value: draft };
    },
    applyBriefEdit(
      id: AgentId,
      expectedRevision: number,
      brief: AgentBrief,
      mode: BriefEditMode,
    ): Result<Agent> {
      const current = state.agents.find((agent) => agent.id === id);
      if (!current)
        return {
          ok: false,
          error: { code: 'not_found', message: 'This preview agent is no longer available.' },
        };
      if (busy(id))
        return {
          ok: false,
          error: {
            code: 'interaction_busy',
            message: 'End the conversation preview before applying agent changes.',
          },
        };
      const result = revisePreviewAgent(current, expectedRevision, brief);
      if (!result.ok) return result;
      const material = changesPurpose(current.brief, result.value.brief);
      if (material && mode === 'update')
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: 'Choose a new agent or explicitly repurpose this one.',
          },
        };
      const agent =
        mode === 'new_agent'
          ? {
              ...result.value,
              id: agentIdSchema.parse(`agent-preview-${++nextId}`),
              revision: 1,
              memory_epoch: 0,
              last_discussed_at: null,
              notes: '',
            }
          : result.value;
      commit({
        ...state,
        briefRevisions: { ...state.briefRevisions, [`${agent.id}:${agent.revision}`]: agent.brief },
        agents:
          mode === 'new_agent'
            ? [...state.agents, agent]
            : state.agents.map((item) => (item.id === id ? agent : item)),
      });
      return { ok: true, value: agent };
    },
    saveNotes(id: AgentId, notes: string): Result<void> {
      if (busy(id))
        return {
          ok: false,
          error: {
            code: 'interaction_busy',
            message: 'End the conversation preview before changing its reference notes.',
          },
        };
      if (notes.length > 20_000)
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'Keep notes within 20,000 characters.' },
        };
      if (!state.agents.some((agent) => agent.id === id))
        return {
          ok: false,
          error: { code: 'not_found', message: 'This preview agent is no longer available.' },
        };
      commit({
        ...state,
        agents: state.agents.map((agent) => (agent.id === id ? { ...agent, notes } : agent)),
      });
      return { ok: true, value: undefined };
    },
    setTranscriptDefault(value: boolean) {
      commit({ ...state, transcriptDefault: value });
    },
    beginSession({
      agent,
      intention,
      focus,
      minutes,
      situation,
      saveTranscript,
    }: {
      agent: Agent;
      intention: Intention;
      focus: string;
      minutes: 5 | 10 | 15;
      situation: string;
      saveTranscript?: boolean;
    }): Result<SessionId> {
      if (busy())
        return {
          ok: false,
          error: {
            code: 'interaction_busy',
            message: 'End the current conversation preview before starting another.',
          },
        };
      const current = state.agents.find((item) => item.id === agent.id);
      if (!current || current.revision !== agent.revision)
        return {
          ok: false,
          error: {
            code: 'revision_conflict',
            message: 'This agent changed. Open setup again to use its current brief.',
          },
        };
      if (!focus.trim() || (intention === 'prepare' && !situation.trim()))
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'Add a focus and, for Prepare, a situation.' },
        };
      const id = sessionIdSchema.parse(`preview-${++nextId}`);
      commit({
        ...state,
        activeSession: {
          id,
          agent_id: agent.id,
          brief_revision: agent.revision,
          memory_epoch: agent.memory_epoch,
          intention,
          focus: focus.trim(),
          scenario:
            intention === 'prepare'
              ? {
                  situation: situation.trim(),
                  audience: null,
                  ai_role: null,
                  position: null,
                  event_date: null,
                }
              : null,
          target_minutes: minutes,
          active_seconds: 0,
          status: 'active',
          started_at: new Date().toISOString(),
          save_transcript: saveTranscript ?? state.transcriptDefault,
          recap: null,
        },
      });
      return { ok: true, value: id };
    },
    pauseSession(id: SessionId, paused: boolean) {
      if (state.activeSession?.id === id && busy())
        commit({
          ...state,
          activeSession: { ...state.activeSession, status: paused ? 'paused' : 'active' },
        });
    },
    endSession(id: SessionId) {
      if (state.activeSession?.id === id)
        commit({ ...state, activeSession: { ...state.activeSession, status: 'completed' } });
    },
    reset() {
      commit(initial());
    },
  };
}
export type PreviewStore = ReturnType<typeof createPreviewStore>;
