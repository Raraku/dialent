import {
  agentIdSchema,
  agentBriefSchema,
  agentSchema,
  draftIdSchema,
  draftSummarySchema,
  sessionIdSchema,
  sessionSchema,
  practiceTurnSchema,
  recapSchema,
  modelIdSchema,
  contextNoteInputSchema,
  contextNoteSchema,
  contextNoteTextLimit,
  maxContextNotes,
  maxWebContextSelection,
  webContextBlockSchema,
  maxMemoryPreferences,
  memoryPreferenceTextLimit,
  memoryPreferenceSchema,
  type Agent,
  type AgentBrief,
  type AgentId,
  type DraftSummary,
  type Intention,
  type Result,
  type Session,
  type SessionId,
  type DraftId,
  type PracticeConnection,
  type PracticeTurn,
  type Recap,
  type RecapStatus,
  type MemoryPreference,
  type MemoryPreferenceId,
  type ContextNote,
  type ContextNoteId,
  type WebContextBlock,
} from '@/domain/contracts';
import {
  agentContextNotes,
  agentMemory,
  agentPreferences,
  canRememberPreference,
} from '@/domain/continuity';
import { compileAgentPrompt } from '@/domain/agent-prompt';
import { savedAttachmentsSchema, type SavedAttachment } from '@/domain/attachments';
import { matchesEditDraft, type AgentEditDraft, type EditDraftVersion } from '@/domain/agent-edit';
import {
  changedFieldOrigins,
  revisedFieldOrigins,
  type BriefConfiguration,
  type FieldOrigins,
} from '@/domain/brief-revision';
import { fixtureAgents, fixtureDrafts, fixtureSessions } from '@/fixtures/data';
import {
  acceptedFieldOrigins,
  draftDetailsSchema,
  leafPaths,
  type DraftDetails,
} from '@/domain/draft-guidance';
import { reviewedDraftBrief } from '@/domain/reviewed-draft';
import { draftExpiryCutoff } from '@/domain/draft-expiry';
import {
  earlierPathMemory,
  matchesPathVersion,
  moduleBrief,
  pathChanges,
  pathForAgent,
  pathSchema,
  planFromAgent,
  rewordModule,
  type Path,
  type PathChange,
  type PathModule,
  type PlannedModule,
  type PathVersion,
} from '@/domain/paths';
import {
  draftMessageSchema,
  maxDraftTranscriptMessages,
  type DraftMessage,
} from '@/domain/draft-transcript';
import { previewHistory, type HistoryPage, type HistoryQuery } from '@/domain/history';
import {
  revisitAt,
  revisitDue,
  revisitPreferencesSchema,
  type RevisitPreferences,
  type RevisitSchedule,
} from '@/domain/revisit';
import { practiceInstructions, type PracticeContext } from '@/services/practice/context';
import type { ContextAttachment } from '@/services/practice/attachments';
import { practiceLimitReached } from '@/services/practice/limits';
import { foregroundBusyMessage, foregroundInUse } from '@/services/foreground';
import {
  inferenceActivityLimit,
  inferenceActivitySchema,
  type InferenceActivity,
} from '@/services/inference/activity';
import { recapWithoutTranscript } from '@/services/recaps/generate';
import { changesPurpose, describeBriefChanges, reviseAgent } from './edits';

export type PreviewDraft = DraftSummary & {
  notes: string;
  details?: DraftDetails;
  transcript?: readonly DraftMessage[];
};
export type PreviewSnapshot = {
  agents: Agent[];
  paths: Path[];
  sessions: Session[];
  drafts: PreviewDraft[];
  agentEdits: Partial<Record<AgentId, AgentEditDraft>>;
  inferenceActivity: InferenceActivity[];
  activeSession: Session | null;
  transcriptDefault: boolean;
  onboardingComplete: boolean;
  resetPending: boolean;
  briefRevisions: Record<string, AgentBrief>;
  reminders: Partial<Record<AgentId, string>>;
  revisitSchedules: Partial<Record<AgentId, RevisitSchedule>>;
  activeSince: number | null;
};
export type BriefEditMode = 'update' | 'new_agent' | 'repurpose';
export const emptySnapshot = (): PreviewSnapshot => ({
  agents: [],
  paths: [],
  sessions: [],
  drafts: [],
  agentEdits: {},
  inferenceActivity: [],
  activeSession: null,
  transcriptDefault: false,
  onboardingComplete: false,
  resetPending: false,
  reminders: {},
  revisitSchedules: {},
  activeSince: null,
  briefRevisions: {},
});

const previewSnapshot = (): PreviewSnapshot => ({
  ...emptySnapshot(),
  agents: [...fixtureAgents],
  sessions: [...fixtureSessions],
  drafts: fixtureDrafts.map((draft) => ({ ...draft, notes: '' })),
  briefRevisions: Object.fromEntries(
    fixtureAgents.map((agent) => [`${agent.id}:${agent.revision}`, agent.brief]),
  ),
});

export type StorePersistence = {
  nextId: number;
  activatedAgent(draftId: string, revision: number): AgentId | undefined;
  briefConfiguration(agentId: AgentId, revision: number): BriefConfiguration | null;
  practiceContext(id: SessionId): PracticeContext | null;
  practiceHistory(query: HistoryQuery): HistoryPage;
  practiceTurns(id: SessionId): PracticeTurn[];
  save(
    previous: PreviewSnapshot,
    next: PreviewSnapshot,
    nextId: number,
    changes?: PracticeWrite,
  ): void;
};

type Activation = {
  draftId: DraftId;
  revision: number;
  agentId: AgentId;
};
type RevisionWrite = { agentId: AgentId; fieldOrigins: FieldOrigins; draftingModel: string | null };
type PracticeWrite = {
  activation?: Activation;
  pathSource?: Pick<Agent, 'id' | 'revision'>;
  pathActivation?: Pick<DraftSummary, 'id' | 'revision'>;
  revision?: RevisionWrite;
  pathRevisions?: RevisionWrite[];
  turn?: { id: SessionId; turn: PracticeTurn };
  purgeTranscript?: SessionId;
  purgeTranscripts?: SessionId[];
  removeSession?: { id: SessionId; agentId: AgentId };
  activity?: InferenceActivity;
  startNotesRevision?: number;
};
type Removal = { stopped: SessionId | null; clearedSources: SessionId[] };

export class NotesRevisionConflict extends Error {}
export class AttachmentsChanged extends Error {}
export class PathRevisionConflict extends Error {}

const notesChanged = {
  ok: false,
  error: {
    code: 'revision_conflict',
    message: 'These notes changed. Reopen this screen to review the saved version.',
  },
} as const;
const attachmentsChanged = {
  ok: false,
  error: {
    code: 'revision_conflict',
    message: 'These attachments changed. Reopen the editor to review the saved files.',
  },
} as const;
const storageError = {
  ok: false,
  error: { code: 'storage_unavailable', message: 'Could not save on this device. Try again.' },
} as const;
const unavailableBrief = {
  ok: false,
  error: { code: 'source_lost', message: 'This agent’s saved instructions could not be verified.' },
} as const;
const pathChanged = {
  ok: false,
  error: { code: 'revision_conflict', message: 'This path changed. Review its current modules.' },
} as const;

export function createPreviewStore() {
  return createAppStore(previewSnapshot());
}

function retainedBriefs(snapshot: PreviewSnapshot) {
  const keys = new Set([
    ...snapshot.agents.map(({ id, revision }) => `${id}:${revision}`),
    ...snapshot.sessions.map(({ agent_id, brief_revision }) => `${agent_id}:${brief_revision}`),
  ]);
  const active = snapshot.activeSession;
  if (active) keys.add(`${active.agent_id}:${active.brief_revision}`);
  for (const [id, draft] of Object.entries(snapshot.agentEdits))
    if (draft) keys.add(`${id}:${draft.baseRevision}`);
  return Object.fromEntries(
    Object.entries(snapshot.briefRevisions).filter(([key]) => keys.has(key)),
  );
}

export function createAppStore(initial: PreviewSnapshot, persistence?: StorePersistence) {
  let state = initial;
  let nextId = persistence?.nextId ?? 0;
  let lastPracticeSequence = 0;
  let activityGeneration = 0;
  let activeAttachments: readonly ContextAttachment[] = [];
  let closingBoundary: { id: SessionId; at: number; activeSeconds: number } | undefined;
  const listeners = new Set<() => void>();
  function newAgent(brief: AgentBrief, notes = '', attachments?: Agent['attachments']) {
    return agentSchema.parse({
      id: `agent-preview-${++nextId}`,
      revision: 1,
      brief,
      notes,
      notes_revision: 1,
      ...(attachments?.length ? { attachments } : {}),
      archived: false,
      memory_epoch: 0,
      last_discussed_at: null,
    });
  }

  function pathPractice(agentId: AgentId, sources?: Session['path_memory_sources']) {
    const entry = pathForAgent(state.paths, agentId);
    if (!entry) return undefined;
    return {
      name: entry.path.name,
      objective: entry.path.objective,
      moduleNumber: entry.index + 1,
      totalModules: entry.path.modules.length,
      memory: earlierPathMemory(state.paths, state.agents, agentId, state.sessions, sources),
    };
  }
  const commit = <T>(
    next: PreviewSnapshot,
    value: T,
    changes?: PracticeWrite,
    startingAttachments?: readonly ContextAttachment[],
  ): Result<T> => {
    if (state.resetPending && next.resetPending)
      return {
        ok: false,
        error: {
          code: 'interaction_busy',
          message: 'Finish the local reset before using Dialent.',
        },
      };
    const prune =
      next.briefRevisions !== state.briefRevisions ||
      next.agentEdits !== state.agentEdits ||
      changes?.removeSession;
    const committed = prune ? { ...next, briefRevisions: retainedBriefs(next) } : next;
    try {
      persistence?.save(state, committed, nextId, changes);
    } catch (error) {
      if (error instanceof NotesRevisionConflict) return notesChanged;
      if (error instanceof AttachmentsChanged) return attachmentsChanged;
      if (error instanceof PathRevisionConflict) return pathChanged;
      return storageError;
    }
    state = committed;
    if (!busy()) activeAttachments = [];
    else if (startingAttachments) activeAttachments = startingAttachments;
    if (closingBoundary && (state.activeSession?.id !== closingBoundary.id || !busy()))
      closingBoundary = undefined;
    listeners.forEach((listener) => listener());
    return { ok: true, value };
  };
  const busy = (agentId?: AgentId) =>
    state.activeSession !== null &&
    ['created', 'active', 'paused'].includes(state.activeSession.status) &&
    (!agentId || state.activeSession.agent_id === agentId);
  const elapsed = (session: Session, at = Date.now()) =>
    session.active_seconds +
    (state.activeSince === null ? 0 : Math.max(0, Math.floor((at - state.activeSince) / 1000)));

  function closedPracticeState(
    current: Session,
    status: 'completed' | 'interrupted',
    partial = false,
  ): PreviewSnapshot {
    const boundary = closingBoundary?.id === current.id ? closingBoundary : undefined;
    const endedAt = boundary?.at ?? Date.now();
    const session: Session = {
      ...current,
      active_seconds: boundary?.activeSeconds ?? elapsed(current, endedAt),
      status,
      ...(current.connection ? { ended_at: new Date(endedAt).toISOString() } : {}),
      ...(current.connection
        ? {
            paused_at: null,
            source_partial: partial || status === 'interrupted',
            recap_status: current.finalized_user_turn_count
              ? current.save_transcript
                ? 'failed_retryable'
                : 'unavailable_source_lost'
              : 'not_applicable',
          }
        : {}),
    };
    const discussed = status === 'completed' && Boolean(session.finalized_user_turn_count);
    const schedule = state.revisitSchedules[session.agent_id];
    return {
      ...state,
      activeSince: null,
      activeSession: session,
      sessions: [session, ...state.sessions],
      agents: discussed
        ? state.agents.map((item) =>
            item.id === session.agent_id
              ? { ...item, last_discussed_at: new Date(endedAt).toISOString() }
              : item,
          )
        : state.agents,
      revisitSchedules:
        discussed && schedule?.snoozedUntil
          ? {
              ...state.revisitSchedules,
              [session.agent_id]: {
                ...schedule,
                snoozedUntil: null,
                revision: schedule.revision + 1,
              },
            }
          : state.revisitSchedules,
    };
  }

  function closeSession(
    id: SessionId,
    status: 'completed' | 'interrupted',
    partial = false,
  ): Result<void> {
    const current = state.activeSession;
    if (!current || current.id !== id || !busy()) return { ok: true, value: undefined };
    if (closingBoundary?.id !== id) {
      const at = Date.now();
      closingBoundary = { id, at, activeSeconds: elapsed(current, at) };
    }
    return commit(closedPracticeState(current, status, partial), undefined);
  }

  function carriesPathMemory(agentId: AgentId, sessionId?: SessionId) {
    return Boolean(
      busy() &&
      state.activeSession?.path_memory_sources?.some((source) =>
        sessionId
          ? source.session_id === sessionId
          : state.sessions.some(
              ({ id, agent_id }) => id === source.session_id && agent_id === agentId,
            ),
      ),
    );
  }

  function closeAffectedPractice(agentId: AgentId, sessionId?: SessionId) {
    const active =
      busy(agentId) || carriesPathMemory(agentId, sessionId) ? state.activeSession : null;
    return {
      active,
      next: active ? closedPracticeState(active, 'interrupted') : state,
    };
  }

  function replaceSavedSession(snapshot: PreviewSnapshot, updated: Session): PreviewSnapshot {
    return {
      ...snapshot,
      sessions: snapshot.sessions.map((item) => (item.id === updated.id ? updated : item)),
      activeSession: snapshot.activeSession?.id === updated.id ? updated : snapshot.activeSession,
    };
  }

  function clearSavedMemory(snapshot: PreviewSnapshot, id: AgentId): PreviewSnapshot {
    const hasSavedMemory = (session: Session) =>
      session.agent_id === id &&
      (session.saved_preferences?.length || session.context_notes?.length);
    if (!snapshot.sessions.some(hasSavedMemory)) return snapshot;
    const sessions = snapshot.sessions.map((session) => {
      if (!hasSavedMemory(session)) return session;
      const updated = { ...session };
      delete updated.saved_preferences;
      delete updated.context_notes;
      return updated;
    });
    return {
      ...snapshot,
      sessions,
      activeSession:
        sessions.find((session) => session.id === snapshot.activeSession?.id) ??
        snapshot.activeSession,
    };
  }

  const changedEdit = {
    ok: false,
    error: {
      code: 'revision_conflict',
      message: 'This edit draft changed. Reopen it and review the latest version.',
    },
  } as const;

  function withoutEdit(id: AgentId) {
    const edits = { ...state.agentEdits };
    delete edits[id];
    return edits;
  }

  function applyBriefEdit(
    id: AgentId,
    expectedRevision: number,
    brief: AgentBrief,
    mode: BriefEditMode,
    saved?: AgentEditDraft,
  ): Result<Agent> {
    const current = state.agents.find((agent) => agent.id === id && !agent.archived);
    if (!current)
      return {
        ok: false,
        error: { code: 'not_found', message: 'This active agent is no longer available.' },
      };
    if (busy())
      return {
        ok: false,
        error: {
          code: 'interaction_busy',
          message: 'End the current conversation before applying agent changes.',
        },
      };
    const result = reviseAgent(current, expectedRevision, brief);
    if (!result.ok) return result;
    let base: BriefConfiguration | null = null;
    if (persistence) {
      try {
        base = persistence.briefConfiguration(id, expectedRevision);
        if (!base) return unavailableBrief;
      } catch {
        return storageError;
      }
    }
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
            notes_revision: 1,
            archived: false,
          }
        : result.value;
    if (mode === 'new_agent') delete agent.attachments;
    const next =
      mode !== 'new_agent' && agent.memory_epoch !== current.memory_epoch
        ? clearSavedMemory(state, id)
        : state;
    return commit(
      {
        ...next,
        agentEdits: saved ? withoutEdit(id) : state.agentEdits,
        briefRevisions: { ...state.briefRevisions, [`${agent.id}:${agent.revision}`]: agent.brief },
        agents:
          mode === 'new_agent'
            ? [...state.agents, agent]
            : state.agents.map((item) => (item.id === id ? agent : item)),
      },
      agent,
      base
        ? {
            revision: {
              agentId: agent.id,
              draftingModel: saved?.draftingModel ?? null,
              fieldOrigins: revisedFieldOrigins(
                current.brief,
                agent.brief,
                base.fieldOrigins,
                saved?.fieldOrigins,
              ),
            },
          }
        : undefined,
    );
  }

  function expirePracticeSession(partial = false): Result<boolean> {
    const session = state.activeSession;
    if (!session?.connection || !busy()) return { ok: true, value: false };
    const boundary = closingBoundary?.id === session.id ? closingBoundary : undefined;
    const now = boundary?.at ?? Date.now();
    const limit = practiceLimitReached(
      session,
      boundary?.activeSeconds ?? elapsed(session, now),
      now,
    );
    if (!limit) return { ok: true, value: false };
    const result = closeSession(
      session.id,
      limit === 'paused' ? 'interrupted' : 'completed',
      partial,
    );
    return result.ok ? { ok: true, value: true } : result;
  }

  const expiredPause = {
    ok: false,
    error: { code: 'source_lost', message: 'This session expired while it was paused.' },
  } as const;

  function setPracticePaused(id: SessionId, paused: boolean): Result<void> {
    const session = state.activeSession;
    if (
      !session ||
      session.id !== id ||
      !busy() ||
      closingBoundary?.id === id ||
      (session.status === 'paused') === paused
    )
      return { ok: true, value: undefined };
    return commit(
      {
        ...state,
        activeSince: paused ? null : Date.now(),
        activeSession: {
          ...session,
          active_seconds: elapsed(session),
          status: paused ? 'paused' : 'active',
          ...(session.connection ? { paused_at: paused ? new Date().toISOString() : null } : {}),
        },
      },
      undefined,
    );
  }

  function storeContext(
    id: SessionId,
    sequence: number,
    input: string | readonly WebContextBlock[],
  ): Result<{ notes: ContextNote[]; added: number }> {
    const session = state.activeSession;
    const agent = state.agents.find((item) => item.id === session?.agent_id);
    if (
      !agent ||
      agent.archived ||
      !session?.connection ||
      session.id !== id ||
      session.status !== 'active' ||
      session.source_revision !== sequence ||
      !session.finalized_user_turn_count ||
      session.brief_revision !== agent.revision ||
      session.memory_epoch !== agent.memory_epoch ||
      closingBoundary?.id === id
    )
      return {
        ok: false,
        error: { code: 'source_lost', message: 'This conversation is no longer active.' },
      };
    const imported = typeof input !== 'string';
    const parsed =
      typeof input === 'string'
        ? contextNoteInputSchema
            .array()
            .length(1)
            .safeParse([{ text: input }])
        : webContextBlockSchema.array().min(1).max(maxWebContextSelection).safeParse(input);
    if (!parsed.success)
      return {
        ok: false,
        error: {
          code: 'invalid_input',
          message: imported
            ? 'The source excerpts were invalid.'
            : `Keep the note within ${contextNoteTextLimit} characters.`,
        },
      };
    const existing = [
      ...(session.context_notes ?? []),
      ...agentContextNotes(agent, state.sessions),
    ];
    const notes: ContextNote[] = [];
    const added: ContextNote[] = [];
    const savedAt = new Date().toISOString();
    const values: readonly { text: string; web_source?: WebContextBlock['web_source'] }[] =
      parsed.data;
    for (const value of values) {
      const source = value.web_source;
      const same = [...existing, ...added].find((item) =>
        source
          ? item.web_source?.url === source.url && item.text === value.text
          : !item.web_source && item.text.toLowerCase() === value.text.toLowerCase(),
      );
      if (same) {
        const { id, text, saved_at, web_source } = same;
        notes.push({ id, text, saved_at, ...(web_source ? { web_source } : {}) });
        continue;
      }
      if (existing.length + added.length >= maxContextNotes)
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: 'Remove saved context from What it remembers to make room.',
          },
        };
      const note = contextNoteSchema.parse({
        ...value,
        id: `context-note-${nextId + added.length + 1}`,
        saved_at: savedAt,
      });
      added.push(note);
      notes.push(note);
    }
    const saved = { notes, added: added.length };
    if (!added.length) return { ok: true, value: saved };
    nextId += added.length;
    const updated = { ...session, context_notes: [...added, ...(session.context_notes ?? [])] };
    return commit({ ...state, activeSession: updated }, saved);
  }

  return {
    localStorage: Boolean(persistence),
    getSnapshot: () => state,
    captureInferenceActivity() {
      const generation = activityGeneration;
      return (activity: InferenceActivity) => {
        if (!persistence || generation !== activityGeneration || state.resetPending) return;
        const parsed = inferenceActivitySchema.safeParse(activity);
        if (!parsed.success) return;
        commit(
          {
            ...state,
            inferenceActivity: [parsed.data, ...state.inferenceActivity].slice(
              0,
              inferenceActivityLimit,
            ),
          },
          undefined,
          { activity: parsed.data },
        );
      };
    },
    clearInferenceActivity(): Result<void> {
      const result = commit({ ...state, inferenceActivity: [] }, undefined);
      if (result.ok) activityGeneration++;
      return result;
    },
    briefForSession: (session: Session) =>
      state.briefRevisions[`${session.agent_id}:${session.brief_revision}`] ?? null,
    practiceHistory(query: HistoryQuery): Result<HistoryPage> {
      try {
        return {
          ok: true,
          value: persistence
            ? persistence.practiceHistory(query)
            : previewHistory(state.sessions, query),
        };
      } catch {
        return {
          ok: false,
          error: { code: 'storage_unavailable', message: 'Could not read saved conversations.' },
        };
      }
    },
    briefConfiguration(id: AgentId, revision: number): Result<BriefConfiguration> {
      try {
        const configuration = persistence?.briefConfiguration(id, revision);
        return configuration ? { ok: true, value: configuration } : unavailableBrief;
      } catch {
        return storageError;
      }
    },
    practiceContext(id: SessionId): Result<PracticeContext> {
      try {
        const context = persistence?.practiceContext(id);
        if (context) {
          const session = state.activeSession?.id === id ? state.activeSession : null;
          const agent = state.agents.find((item) => item.id === session?.agent_id);
          if (session && busy() && activeAttachments.length)
            context.attachments = activeAttachments;
          if (
            session &&
            agent?.memory_epoch === session.memory_epoch &&
            agent.revision === session.brief_revision &&
            busy(agent.id)
          ) {
            if (session.memory_sources?.length)
              context.memory = agentMemory(agent, state.sessions, session.memory_sources);
            context.path = pathPractice(agent.id, session.path_memory_sources ?? []);
            if (session.memory_preference_ids?.length)
              context.preferences = agentPreferences(
                agent,
                state.sessions,
                session.memory_preference_ids,
              );
            const contextNotes = [
              ...(session.context_notes ?? []),
              ...agentContextNotes(agent, state.sessions, session.context_note_ids ?? []),
            ];
            if (contextNotes.length) context.contextNotes = contextNotes;
            if (agent.attachments?.length) context.savedAttachments = agent.attachments;
          }
          return { ok: true, value: context };
        }
        return {
          ok: false,
          error: {
            code: 'source_lost',
            message: 'This session’s saved agent context is unavailable.',
          },
        };
      } catch {
        return storageError;
      }
    },
    retainedPracticeTurns(id: SessionId): Result<PracticeTurn[]> {
      try {
        return { ok: true, value: persistence?.practiceTurns(id) ?? [] };
      } catch {
        return storageError;
      }
    },
    deleteSavedTranscripts(): Result<Removal> {
      const active = busy() ? state.activeSession : null;
      let next = active ? closedPracticeState(active, 'interrupted') : state;
      const sources = next.sessions.filter((item) => item.connection && item.save_transcript);
      try {
        for (const session of sources) {
          const recap = session.recap
            ? recapWithoutTranscript(session.recap, persistence?.practiceTurns(session.id) ?? [])
            : null;
          next = replaceSavedSession(next, {
            ...session,
            save_transcript: false,
            transcript_deleted: true,
            source_revision: (session.source_revision ?? 0) + 1,
            recap,
            recap_status: recap ? 'ready' : 'unavailable_source_lost',
            ...(recap ? { recap_version: (session.recap_version ?? 1) + 1 } : {}),
          });
        }
      } catch {
        return storageError;
      }
      const clearedSources = sources.map((item) => item.id);
      return commit(
        {
          ...next,
          drafts: next.drafts.map((draft) => {
            const cleaned = { ...draft };
            delete cleaned.transcript;
            return cleaned;
          }),
        },
        { stopped: active?.id ?? null, clearedSources },
        { purgeTranscripts: clearedSources },
      );
    },
    deleteUnfinishedDrafts(): Result<void> {
      return commit({ ...state, drafts: [], agentEdits: {} }, undefined);
    },
    deleteTranscript(id: SessionId): Result<Removal> {
      const session = state.sessions.find((item) => item.id === id);
      if (!session?.connection || !session.save_transcript)
        return {
          ok: false,
          error: { code: 'source_lost', message: 'This transcript is no longer available.' },
        };
      let recap = session.recap;
      try {
        if (recap) recap = recapWithoutTranscript(recap, persistence?.practiceTurns(id) ?? []);
      } catch {
        return storageError;
      }
      const { next, active } = closeAffectedPractice(session.agent_id, session.id);
      const updated: Session = {
        ...session,
        save_transcript: false,
        transcript_deleted: true,
        source_revision: (session.source_revision ?? 0) + 1,
        recap,
        recap_status: recap ? 'ready' : 'unavailable_source_lost',
        ...(recap ? { recap_version: (session.recap_version ?? 1) + 1 } : {}),
      };
      return commit(
        {
          ...next,
          activeSession: next.activeSession?.id === id ? updated : next.activeSession,
          sessions: next.sessions.map((item) => (item.id === id ? updated : item)),
        },
        { stopped: active?.id ?? null, clearedSources: [id] },
        { purgeTranscript: id },
      );
    },
    deleteSession(id: SessionId): Result<Removal> {
      const session =
        state.sessions.find((item) => item.id === id) ??
        (state.activeSession?.id === id ? state.activeSession : null);
      if (!session?.connection)
        return {
          ok: false,
          error: { code: 'not_found', message: 'This session is no longer available.' },
        };
      const { next, active } = closeAffectedPractice(session.agent_id, session.id);
      const sessions = next.sessions.filter((item) => item.id !== id);
      const lastRevisit = next.sessions.find(
        (item) =>
          item.agent_id === session.agent_id &&
          item.status === 'completed' &&
          item.finalized_user_turn_count,
      );
      const updateAnchor = lastRevisit?.id === id;
      const previous = updateAnchor
        ? sessions.find(
            (item) =>
              item.agent_id === session.agent_id &&
              item.status === 'completed' &&
              item.finalized_user_turn_count,
          )
        : null;
      const anchor = previous
        ? (previous.ended_at ??
          new Date(Date.parse(previous.started_at) + previous.active_seconds * 1000).toISOString())
        : null;
      const agents = updateAnchor
        ? next.agents.map((agent) =>
            agent.id === session.agent_id ? { ...agent, last_discussed_at: anchor } : agent,
          )
        : next.agents;
      const schedule = next.revisitSchedules[session.agent_id];
      return commit(
        {
          ...next,
          activeSession: next.activeSession?.id === id ? null : next.activeSession,
          agents,
          sessions,
          revisitSchedules:
            updateAnchor && schedule
              ? {
                  ...next.revisitSchedules,
                  [session.agent_id]: {
                    ...schedule,
                    snoozedUntil: null,
                    revision: schedule.revision + 1,
                  },
                }
              : next.revisitSchedules,
        },
        { stopped: active?.id ?? null, clearedSources: [id] },
        { removeSession: { id, agentId: session.agent_id } },
      );
    },
    deleteAgent(id: AgentId): Result<Removal> {
      if (!state.agents.some((agent) => agent.id === id))
        return {
          ok: false,
          error: { code: 'not_found', message: 'This agent is no longer available.' },
        };
      const agents = state.agents.filter((agent) => agent.id !== id);
      const entry = pathForAgent(state.paths, id);
      const paths = entry
        ? state.paths.flatMap((path) => {
            if (path !== entry.path) return [path];
            const modules = path.modules.filter(({ agentId }) => agentId !== id);
            return modules.length ? [{ ...path, modules, revision: path.revision + 1 }] : [];
          })
        : state.paths;
      const { next, active } = closeAffectedPractice(id);
      const sessions = next.sessions.filter((session) => session.agent_id !== id);
      const stopped = active?.id ?? null;
      const revisitSchedules = { ...state.revisitSchedules };
      delete revisitSchedules[id];
      return commit(
        {
          ...next,
          agents,
          paths,
          sessions,
          revisitSchedules,
          agentEdits: withoutEdit(id),
          ...(next.activeSession?.agent_id === id
            ? { activeSession: null, activeSince: null }
            : {}),
        },
        {
          stopped,
          clearedSources: state.sessions
            .filter((session) => session.agent_id === id)
            .map((session) => session.id),
        },
      );
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    expireDrafts(now = new Date()): Result<void> {
      if (!persistence || state.resetPending) return { ok: true, value: undefined };
      const cutoff = draftExpiryCutoff(now);
      const drafts = state.drafts.filter((draft) => draft.updated_at >= cutoff);
      const edits = Object.entries(state.agentEdits);
      const currentEdits = edits.filter(([, edit]) => edit && edit.updatedAt >= cutoff);
      if (drafts.length === state.drafts.length && currentEdits.length === edits.length)
        return { ok: true, value: undefined };
      return commit({ ...state, drafts, agentEdits: Object.fromEntries(currentEdits) }, undefined);
    },
    saveGoal(
      goal: string,
      notes = '',
      draftId?: string,
      details?: DraftDetails,
      expectedRevision?: number,
      options?: { saveTranscript?: boolean; message?: DraftMessage; reserveReply?: boolean },
    ): Result<PreviewDraft> {
      const previous = state.drafts.find((draft) => draft.id === draftId);
      if (
        draftId &&
        (!previous || (expectedRevision !== undefined && previous.revision !== expectedRevision))
      )
        return {
          ok: false,
          error: {
            code: 'revision_conflict',
            message: 'This draft changed. Reopen it from Agents.',
          },
        };
      const parsed = draftSummarySchema.safeParse({
        id: previous?.id ?? `draft-preview-${++nextId}`,
        revision: (previous?.revision ?? 0) + 1,
        opening_goal: goal,
        updated_at: new Date().toISOString(),
      });
      const validatedDetails = draftDetailsSchema.optional().safeParse(details);
      if (!parsed.success || notes.length > 20_000 || !validatedDetails.success)
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: 'Add a goal and keep notes within 20,000 characters.',
          },
        };
      let transcript = previous ? previous.transcript : options?.saveTranscript ? [] : undefined;
      if (transcript && options?.message) {
        const message = draftMessageSchema.safeParse(options.message);
        if (!message.success)
          return {
            ok: false,
            error: { code: 'invalid_input', message: 'Shorten your setup message before sending.' },
          };
        const last =
          message.data.kind === 'goal'
            ? transcript.findLast((item) => item.kind === 'goal')
            : transcript.at(-1);
        if (last?.kind !== message.data.kind || last.text !== message.data.text)
          transcript = [...transcript, message.data];
        if (transcript.length + Number(Boolean(options.reserveReply)) > maxDraftTranscriptMessages)
          return {
            ok: false,
            error: {
              code: 'invalid_input',
              message: 'This setup transcript is full. Continue by editing the brief manually.',
            },
          };
      }
      const draft = {
        ...parsed.data,
        notes,
        ...(validatedDetails.data ? { details: validatedDetails.data } : {}),
        ...(transcript ? { transcript } : {}),
      };
      return commit(
        { ...state, drafts: [...state.drafts.filter((item) => item.id !== draft.id), draft] },
        draft,
      );
    },
    publishDraft(draftId: string, expectedRevision: number): Result<Agent> {
      const draft = state.drafts.find((item) => item.id === draftId);
      if (!draft && persistence) {
        try {
          const agentId = persistence.activatedAgent(draftId, expectedRevision);
          const agent = state.agents.find(({ id }) => id === agentId);
          if (agent) return { ok: true, value: agent };
        } catch {
          return storageError;
        }
      }
      if (!draft || draft.revision !== expectedRevision)
        return {
          ok: false,
          error: {
            code: 'revision_conflict',
            message: 'This draft changed. Refine and review it again.',
          },
        };
      const brief = reviewedDraftBrief(draft.opening_goal, draft.details);
      if (!brief || !draft.details)
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: 'Add a knowledge area and a purpose before creating the agent.',
          },
        };
      const agent = newAgent(brief, draft.notes, draft.details.attachments);
      return commit(
        {
          ...state,
          agents: [...state.agents, agent],
          drafts: state.drafts.filter((item) => item.id !== draft.id),
          briefRevisions: { ...state.briefRevisions, [`${agent.id}:1`]: agent.brief },
        },
        agent,
        {
          activation: {
            draftId: draft.id,
            revision: draft.revision,
            agentId: agent.id,
          },
          revision: {
            agentId: agent.id,
            fieldOrigins: acceptedFieldOrigins(brief, draft.details),
            draftingModel: draft.details.guidance ? (draft.details.draftingModel ?? null) : null,
          },
        },
      );
    },
    publishPath(draftId: string, expectedRevision: number): Result<Path> {
      const id = `path-${draftId}`;
      const existing = state.paths.find((path) => path.id === id);
      if (existing?.draftRevision === expectedRevision) return { ok: true, value: existing };
      const draft = state.drafts.find((item) => item.id === draftId);
      if (!draft || draft.revision !== expectedRevision) return pathChanged;
      const { pathReview: plan, attachments } = draft.details ?? {};
      if (!plan)
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'Review the modules before creating the path.' },
        };
      const agents = plan.modules.map((module, index) =>
        newAgent(
          moduleBrief(module, plan.area),
          index === 0 ? draft.notes : '',
          index === 0 ? attachments : undefined,
        ),
      );
      const path = pathSchema.parse({
        id,
        revision: 1,
        draftRevision: expectedRevision,
        name: plan.name,
        area: plan.area,
        objective: plan.objective,
        modules: agents.map((agent, index) => ({
          agentId: agent.id,
          status: plan.modules[index]!.skipped ? 'skipped' : 'pending',
          minutes: plan.modules[index]!.minutes,
        })),
      });
      return commit(
        {
          ...state,
          paths: [...state.paths, path],
          agents: [...state.agents, ...agents],
          drafts: state.drafts.filter((item) => item.id !== draftId),
          briefRevisions: {
            ...state.briefRevisions,
            ...Object.fromEntries(agents.map((agent) => [`${agent.id}:1`, agent.brief])),
          },
        },
        path,
        {
          pathActivation: { id: draft.id, revision: expectedRevision },
          pathRevisions: agents.map((agent) => ({
            agentId: agent.id,
            fieldOrigins: Object.fromEntries(
              leafPaths(agent.brief).map((key) => [key, 'accepted']),
            ),
            draftingModel: draft.details?.draftingModel ?? null,
          })),
        },
      );
    },
    createPathFromAgent(
      source: Pick<Agent, 'id' | 'revision'>,
      modules: readonly PlannedModule[],
      draftingModel?: string,
    ): Result<Path> {
      const agent = state.agents.find(({ id }) => id === source.id);
      if (
        !agent ||
        agent.archived ||
        agent.revision !== source.revision ||
        pathForAgent(state.paths, agent.id)
      )
        return pathChanged;
      if (busy())
        return {
          ok: false,
          error: {
            code: 'interaction_busy',
            message: 'End the current conversation before creating a path.',
          },
        };
      const plan = planFromAgent(agent.brief, modules);
      if (!plan)
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'Review the modules before creating the path.' },
        };
      const newAgents = plan.modules
        .slice(1)
        .map((module) => newAgent(moduleBrief(module, plan.area)));
      const path = pathSchema.parse({
        id: `path-for-${agent.id}`,
        revision: 1,
        draftRevision: 1,
        name: plan.name,
        area: plan.area,
        objective: plan.objective,
        modules: [agent, ...newAgents].map(({ id }, index) => ({
          agentId: id,
          status: plan.modules[index]!.skipped ? 'skipped' : 'pending',
          minutes: plan.modules[index]!.minutes,
        })),
      });
      return commit(
        {
          ...state,
          paths: [...state.paths, path],
          agents: [...state.agents, ...newAgents],
          briefRevisions: {
            ...state.briefRevisions,
            ...Object.fromEntries(newAgents.map((item) => [`${item.id}:1`, item.brief])),
          },
        },
        path,
        {
          pathSource: source,
          pathRevisions: newAgents.map((item) => ({
            agentId: item.id,
            fieldOrigins: Object.fromEntries(leafPaths(item.brief).map((key) => [key, 'accepted'])),
            draftingModel: draftingModel ?? null,
          })),
        },
      );
    },
    setPathModuleStatus(
      id: string,
      expectedRevision: number,
      agentId: AgentId,
      status: PathModule['status'],
    ): Result<Path> {
      const path = state.paths.find((item) => item.id === id);
      if (!path || path.revision !== expectedRevision) return pathChanged;
      const module = path.modules.find((item) => item.agentId === agentId);
      if (!module || !state.agents.some((agent) => agent.id === agentId && !agent.archived))
        return pathChanged;
      if (module.status === status) return { ok: true, value: path };
      const updated: Path = {
        ...path,
        revision: path.revision + 1,
        modules: path.modules.map((item) => (item === module ? { ...item, status } : item)),
      };
      return commit(
        { ...state, paths: state.paths.map((item) => (item === path ? updated : item)) },
        updated,
      );
    },
    applyPathChanges(
      version: PathVersion,
      proposal: readonly PathChange[],
      draftingModel?: string,
    ): Result<Path> {
      const path = state.paths.find((item) => item.id === version.id);
      if (!path || !matchesPathVersion(path, state.agents, version)) return pathChanged;
      if (busy())
        return {
          ok: false,
          error: {
            code: 'interaction_busy',
            message: 'End the current conversation before applying path changes.',
          },
        };
      const changes = pathChanges(proposal, path, state.agents);
      if (!changes?.length)
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'There are no valid path changes to apply.' },
        };
      const modules = [...path.modules];
      const replacements = new Map<AgentId, Agent>();
      const pathRevisions: RevisionWrite[] = [];
      for (const change of changes) {
        if (change.kind === 'add') {
          const agent = newAgent(moduleBrief(change.module, path.area));
          replacements.set(agent.id, agent);
          modules.push({
            agentId: agent.id,
            status: 'pending',
            minutes: change.module.minutes,
          });
          pathRevisions.push({
            agentId: agent.id,
            fieldOrigins: Object.fromEntries(
              leafPaths(agent.brief).map((key) => [key, 'suggested']),
            ),
            draftingModel: draftingModel ?? null,
          });
        } else if (change.kind === 'status') {
          const index = modules.findIndex((module) => module.agentId === change.agentId);
          modules[index] = { ...modules[index]!, status: change.status };
        } else {
          const agent = state.agents.find((item) => item.id === change.agentId)!;
          if (state.agentEdits[agent.id])
            return {
              ok: false,
              error: {
                code: 'revision_conflict',
                message: `Finish the saved brief edit for ${agent.brief.name} first.`,
              },
            };
          const brief = rewordModule(agent.brief, change);
          let base: BriefConfiguration | null = null;
          try {
            base = persistence?.briefConfiguration(agent.id, agent.revision) ?? null;
            if (persistence && !base) return unavailableBrief;
          } catch {
            return storageError;
          }
          replacements.set(agent.id, { ...agent, brief, revision: agent.revision + 1 });
          pathRevisions.push({
            agentId: agent.id,
            fieldOrigins: revisedFieldOrigins(
              agent.brief,
              brief,
              base?.fieldOrigins ?? null,
              changedFieldOrigins(agent.brief, brief, undefined, 'suggested'),
            ),
            draftingModel: draftingModel ?? null,
          });
        }
      }
      const agents = state.agents.map((agent) => replacements.get(agent.id) ?? agent);
      const existing = new Set(state.agents.map(({ id }) => id));
      const updated = { ...path, modules, revision: path.revision + 1 };
      return commit(
        {
          ...state,
          agents: [...agents, ...[...replacements.values()].filter(({ id }) => !existing.has(id))],
          paths: state.paths.map((item) => (item === path ? updated : item)),
          briefRevisions: {
            ...state.briefRevisions,
            ...Object.fromEntries(
              [...replacements.values()].map((agent) => [
                `${agent.id}:${agent.revision}`,
                agent.brief,
              ]),
            ),
          },
        },
        updated,
        { pathRevisions },
      );
    },
    discardDraft(draftId: string, expectedRevision: number): Result<void> {
      const draft = state.drafts.find((item) => item.id === draftId);
      if (!draft || draft.revision !== expectedRevision)
        return {
          ok: false,
          error: {
            code: 'revision_conflict',
            message: 'This draft changed. Reopen it from Agents.',
          },
        };
      return commit(
        { ...state, drafts: state.drafts.filter((item) => item.id !== draft.id) },
        undefined,
      );
    },
    setReminder(id: AgentId, date: string | null) {
      const reminders = { ...state.reminders };
      if (date) reminders[id] = date;
      else delete reminders[id];
      return commit({ ...state, reminders }, undefined);
    },
    saveRevisitSchedule(
      id: AgentId,
      preferences: RevisitPreferences,
      expectedRevision: number,
    ): Result<void> {
      const agent = state.agents.find((item) => item.id === id && !item.archived);
      const previous = state.revisitSchedules[id];
      if (!agent || (previous?.revision ?? 0) !== expectedRevision)
        return {
          ok: false,
          error: {
            code: 'revision_conflict',
            message: 'This revisit schedule changed. Review it again.',
          },
        };
      const parsed = revisitPreferencesSchema.safeParse(preferences);
      if (!parsed.success)
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: 'Enter a cadence from 1 to 90 days, a 24-hour time, and a valid time zone.',
          },
        };
      const updated = { ...parsed.data, notify: parsed.data.enabled && parsed.data.notify };
      const sameTiming =
        previous?.cadenceDays === updated.cadenceDays &&
        previous.localTime === updated.localTime &&
        previous.timeZone === updated.timeZone;
      if (sameTiming && previous.enabled === updated.enabled && previous.notify === updated.notify)
        return { ok: true, value: undefined };
      const schedule: RevisitSchedule = {
        ...updated,
        enabledAt: previous?.enabled ? previous.enabledAt : new Date().toISOString(),
        snoozedUntil:
          sameTiming && previous.enabled && updated.enabled ? previous.snoozedUntil : null,
        revision: expectedRevision + 1,
      };
      return commit(
        {
          ...state,
          revisitSchedules: { ...state.revisitSchedules, [id]: schedule },
        },
        undefined,
      );
    },
    snoozeRevisit(id: AgentId, expectedRevision: number): Result<void> {
      const agent = state.agents.find((item) => item.id === id);
      const schedule = state.revisitSchedules[id];
      const now = Date.now();
      if (!agent || !schedule || schedule.revision !== expectedRevision)
        return {
          ok: false,
          error: {
            code: 'revision_conflict',
            message: 'This revisit schedule changed. Review it again.',
          },
        };
      const due = revisitDue(agent, schedule);
      if (due === null || due > now)
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'This agent is not due for a revisit.' },
        };
      const next = revisitAt(now, 1, schedule.localTime, schedule.timeZone);
      return commit(
        {
          ...state,
          revisitSchedules: {
            ...state.revisitSchedules,
            [id]: {
              ...schedule,
              snoozedUntil: new Date(next).toISOString(),
              revision: schedule.revision + 1,
            },
          },
        },
        undefined,
      );
    },
    setAgentArchived(id: AgentId, archived: boolean): Result<void> {
      const agent = state.agents.find((item) => item.id === id);
      if (!agent)
        return {
          ok: false,
          error: { code: 'not_found', message: 'This agent is no longer available.' },
        };
      if (agent.archived === archived) return { ok: true, value: undefined };
      if (busy(id))
        return {
          ok: false,
          error: {
            code: 'interaction_busy',
            message: 'End the conversation before archiving this agent.',
          },
        };
      const schedule = state.revisitSchedules[id];
      return commit(
        {
          ...state,
          agents: state.agents.map((item) => (item.id === id ? { ...item, archived } : item)),
          revisitSchedules:
            archived && schedule
              ? {
                  ...state.revisitSchedules,
                  [id]: {
                    ...schedule,
                    enabled: false,
                    notify: false,
                    snoozedUntil: null,
                    revision: schedule.revision + 1,
                  },
                }
              : state.revisitSchedules,
        },
        undefined,
      );
    },
    applyBriefEdit(
      id: AgentId,
      expectedRevision: number,
      brief: AgentBrief,
      mode: BriefEditMode,
    ): Result<Agent> {
      if (persistence)
        return {
          ok: false,
          error: { code: 'source_lost', message: 'Save and review the draft before applying.' },
        };
      return applyBriefEdit(id, expectedRevision, brief, mode);
    },
    saveAgentEdit(
      id: AgentId,
      baseRevision: number,
      brief: AgentBrief,
      expected: EditDraftVersion | null,
      modelId?: string,
    ): Result<AgentEditDraft> {
      const current = state.agents.find((agent) => agent.id === id && !agent.archived);
      const previous = state.agentEdits[id];
      if (
        !current ||
        current.revision !== baseRevision ||
        (expected ? !matchesEditDraft(previous, expected) : Boolean(previous)) ||
        (previous && previous.baseRevision !== baseRevision)
      )
        return changedEdit;
      const parsed = agentBriefSchema.safeParse(brief);
      const model = modelIdSchema.optional().safeParse(modelId);
      if (
        !parsed.success ||
        !model.success ||
        !describeBriefChanges(current.brief, parsed.data).length
      )
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'Save a valid brief with at least one change.' },
        };
      if (previous && !describeBriefChanges(previous.brief, parsed.data).length)
        return { ok: true, value: previous };
      const draftingModel = model.data ?? previous?.draftingModel;
      const draft: AgentEditDraft = {
        id: previous?.id ?? draftIdSchema.parse(`edit-${++nextId}`),
        baseRevision,
        revision: (previous?.revision ?? 0) + 1,
        brief: parsed.data,
        updatedAt: new Date().toISOString(),
        fieldOrigins: changedFieldOrigins(
          current.brief,
          parsed.data,
          previous,
          model.data ? 'suggested' : 'user_edit',
        ),
        ...(draftingModel ? { draftingModel } : {}),
      };
      return commit({ ...state, agentEdits: { ...state.agentEdits, [id]: draft } }, draft);
    },
    publishAgentEdit(id: AgentId, expected: EditDraftVersion, mode: BriefEditMode): Result<Agent> {
      const draft = state.agentEdits[id];
      if (!matchesEditDraft(draft, expected)) return changedEdit;
      return applyBriefEdit(id, draft.baseRevision, draft.brief, mode, draft);
    },
    discardAgentEdit(id: AgentId, expected: EditDraftVersion): Result<void> {
      if (!matchesEditDraft(state.agentEdits[id], expected)) return changedEdit;
      return commit({ ...state, agentEdits: withoutEdit(id) }, undefined);
    },
    saveNotes(id: AgentId, notes: string, expectedRevision?: number): Result<void> {
      if (busy(id))
        return {
          ok: false,
          error: {
            code: 'interaction_busy',
            message: 'End the conversation before changing its reference notes.',
          },
        };
      if (notes.length > 20_000)
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'Keep notes within 20,000 characters.' },
        };
      const current = state.agents.find((agent) => agent.id === id);
      if (!current)
        return {
          ok: false,
          error: { code: 'not_found', message: 'This agent is no longer available.' },
        };
      if (expectedRevision !== undefined && current.notes_revision !== expectedRevision)
        return notesChanged;
      if (notes === current.notes) return { ok: true, value: undefined };
      const updated = { ...current, notes, notes_revision: current.notes_revision + 1 };
      return commit(
        {
          ...state,
          agents: state.agents.map((agent) => (agent.id === id ? updated : agent)),
        },
        undefined,
      );
    },
    rememberContext(id: SessionId, sequence: number, text: string): Result<ContextNote> {
      const result = storeContext(id, sequence, text);
      return result.ok ? { ok: true, value: result.value.notes[0]! } : result;
    },
    saveAgentAttachments(
      id: AgentId,
      files: readonly SavedAttachment[],
      expected: Pick<Agent, 'revision' | 'attachments'>,
    ): Result<void> {
      if (busy(id))
        return {
          ok: false,
          error: {
            code: 'interaction_busy',
            message: 'End the conversation before editing attachments.',
          },
        };
      const agent = state.agents.find((item) => item.id === id);
      if (
        !agent ||
        agent.revision !== expected.revision ||
        agent.attachments !== expected.attachments
      )
        return attachmentsChanged;
      const parsed = savedAttachmentsSchema.safeParse(files);
      if (!parsed.success)
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: 'Check that every attachment contains readable text.',
          },
        };
      const updated = { ...agent };
      if (parsed.data.length) updated.attachments = parsed.data;
      else delete updated.attachments;
      return commit(
        { ...state, agents: state.agents.map((item) => (item.id === id ? updated : item)) },
        undefined,
      );
    },
    rememberWebContext(
      id: SessionId,
      sequence: number,
      blocks: readonly WebContextBlock[],
    ): Result<number> {
      const result = storeContext(id, sequence, blocks);
      return result.ok ? { ok: true, value: result.value.added } : result;
    },
    removeContextNote(id: AgentId, noteId: ContextNoteId): Result<SessionId | null> {
      const agent = state.agents.find((item) => item.id === id);
      const note =
        agent && agentContextNotes(agent, state.sessions).find((item) => item.id === noteId);
      const source = note && state.sessions.find((session) => session.id === note.source);
      if (!source?.context_notes)
        return {
          ok: false,
          error: { code: 'not_found', message: 'This saved context note is no longer available.' },
        };
      const active =
        busy(id) && state.activeSession?.context_note_ids?.includes(noteId)
          ? state.activeSession
          : null;
      const next = active ? closedPracticeState(active, 'interrupted') : state;
      const remaining = source.context_notes.filter((item) => item.id !== noteId);
      const updated = { ...source };
      if (remaining.length) updated.context_notes = remaining;
      else delete updated.context_notes;
      return commit(replaceSavedSession(next, updated), active?.id ?? null);
    },
    rememberPreference(id: SessionId, text: string): Result<MemoryPreference> {
      const source = state.sessions.find((session) => session.id === id);
      const agent = state.agents.find((item) => item.id === source?.agent_id);
      if (!source || !agent || !canRememberPreference(agent, source))
        return {
          ok: false,
          error: {
            code: 'source_lost',
            message: 'This conversation is outside the agent’s current memory.',
          },
        };
      const value = text.trim();
      if (!value || value.length > memoryPreferenceTextLimit)
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: `Enter a preference up to ${memoryPreferenceTextLimit} characters.`,
          },
        };
      const existing = agentPreferences(agent, state.sessions);
      const same = existing.find((item) => item.text.toLowerCase() === value.toLowerCase());
      if (same) {
        const { id, text, saved_at } = same;
        return { ok: true, value: { id, text, saved_at } };
      }
      if (existing.length >= maxMemoryPreferences)
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: `This agent has ${maxMemoryPreferences} saved preferences. Remove one from Conversation memory first.`,
          },
        };
      const preference = memoryPreferenceSchema.parse({
        id: `memory-preference-${++nextId}`,
        text: value,
        saved_at: new Date().toISOString(),
      });
      return commit(
        replaceSavedSession(state, {
          ...source,
          saved_preferences: [preference, ...(source.saved_preferences ?? [])],
        }),
        preference,
      );
    },
    removePreference(id: AgentId, preferenceId: MemoryPreferenceId): Result<SessionId | null> {
      const agent = state.agents.find((item) => item.id === id);
      const preference =
        agent && agentPreferences(agent, state.sessions).find((item) => item.id === preferenceId);
      const source =
        preference && state.sessions.find((session) => session.id === preference.source);
      if (!source?.saved_preferences)
        return {
          ok: false,
          error: { code: 'not_found', message: 'This saved preference is no longer available.' },
        };
      const active =
        busy(id) && state.activeSession?.memory_preference_ids?.includes(preferenceId)
          ? state.activeSession
          : null;
      const next = active ? closedPracticeState(active, 'interrupted') : state;
      const remaining = source.saved_preferences.filter((item) => item.id !== preferenceId);
      const updated = { ...source };
      if (remaining.length) updated.saved_preferences = remaining;
      else delete updated.saved_preferences;
      return commit(replaceSavedSession(next, updated), active?.id ?? null);
    },
    forgetRecapItem(id: AgentId, sessionId: SessionId, text: string): Result<SessionId | null> {
      const agent = state.agents.find((item) => item.id === id);
      const source = state.sessions.find((item) => item.id === sessionId);
      if (
        !agent ||
        !source?.recap ||
        source.agent_id !== id ||
        source.memory_epoch !== agent.memory_epoch ||
        ![...source.recap.covered, ...source.recap.revisit_questions].includes(text)
      )
        return {
          ok: false,
          error: { code: 'not_found', message: 'This memory item is no longer available.' },
        };
      const active =
        (busy(id) &&
          state.activeSession?.memory_sources?.some((item) => item.session_id === sessionId)) ||
        carriesPathMemory(id, sessionId)
          ? state.activeSession
          : null;
      const next = active ? closedPracticeState(active, 'interrupted') : state;
      return commit(
        replaceSavedSession(next, {
          ...source,
          forgotten_memory: [...new Set([...(source.forgotten_memory ?? []), text])],
        }),
        active?.id ?? null,
      );
    },
    resetMemory(id: AgentId, expectedEpoch: number): Result<SessionId | null> {
      const agent = state.agents.find((item) => item.id === id);
      if (!agent || agent.memory_epoch !== expectedEpoch)
        return {
          ok: false,
          error: {
            code: 'revision_conflict',
            message: 'This agent’s memory changed. Review it again.',
          },
        };
      const { active, next } = closeAffectedPractice(id);
      return commit(
        {
          ...clearSavedMemory(next, id),
          agents: next.agents.map((item) =>
            item.id === id ? { ...item, memory_epoch: item.memory_epoch + 1 } : item,
          ),
        },
        active?.id ?? null,
      );
    },
    completeOnboarding(): Result<void> {
      return commit({ ...state, onboardingComplete: true }, undefined);
    },
    setTranscriptDefault(value: boolean) {
      return commit({ ...state, transcriptDefault: value }, undefined);
    },
    beginSession({
      agent,
      intention,
      focus,
      minutes,
      situation,
      scenarioDetails,
      saveTranscript,
      connection,
      useNotes = false,
      attachments = [],
    }: {
      agent: Agent;
      intention: Intention;
      focus: string;
      minutes: 5 | 10 | 15;
      situation: string;
      scenarioDetails?: Omit<NonNullable<Session['scenario']>, 'situation'>;
      saveTranscript?: boolean;
      connection?: PracticeConnection;
      useNotes?: boolean;
      attachments?: readonly ContextAttachment[];
    }): Result<SessionId> {
      const expiration = expirePracticeSession();
      if (!expiration.ok) return expiration;
      if (busy())
        return {
          ok: false,
          error: {
            code: 'interaction_busy',
            message: 'End the current conversation before starting another.',
          },
        };
      const current = state.agents.find((item) => item.id === agent.id);
      if (
        !current ||
        current.archived ||
        current.revision !== agent.revision ||
        (useNotes && current.notes_revision !== agent.notes_revision) ||
        current.memory_epoch !== agent.memory_epoch
      )
        return {
          ok: false,
          error: {
            code: 'revision_conflict',
            message: 'This agent changed. Reopen setup to review its current brief and notes.',
          },
        };
      if (!focus.trim() || (intention === 'prepare' && !situation.trim()))
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'Add a focus and, for Prepare, a situation.' },
        };
      if (persistence && !connection)
        return {
          ok: false,
          error: {
            code: 'credential_unavailable',
            message: 'Save an AI connection before starting practice.',
          },
        };
      if (persistence && foregroundInUse())
        return {
          ok: false,
          error: {
            code: 'interaction_busy',
            message: foregroundBusyMessage,
          },
        };
      const id = sessionIdSchema.parse(`${persistence ? 'session' : 'preview'}-${++nextId}`);
      const savedScenario = current.brief.scenario;
      const session = sessionSchema.safeParse({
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
                ...(savedScenario?.situation === situation.trim() ? savedScenario : null),
                ...scenarioDetails,
              }
            : null,
        target_minutes: minutes,
        active_seconds: 0,
        status: 'active',
        started_at: new Date().toISOString(),
        save_transcript: saveTranscript ?? state.transcriptDefault,
        recap: null,
        ...(connection
          ? {
              connection,
              use_notes: useNotes,
              finalized_user_turn_count: 0,
              paused_at: null,
              source_revision: 0,
            }
          : {}),
      });
      if (!session.success)
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'Check the focus and situation length.' },
        };
      if (persistence || attachments.length) {
        try {
          const configuration = persistence?.briefConfiguration(current.id, current.revision);
          if (persistence && !configuration) return unavailableBrief;
          const instructions = practiceInstructions(session.data, {
            compiledPrompt: configuration?.compiledPrompt ?? compileAgentPrompt(current.brief),
            notes: useNotes ? current.notes : '',
            attachments,
            memory: agentMemory(current, state.sessions),
            preferences: agentPreferences(current, state.sessions),
            contextNotes: agentContextNotes(current, state.sessions),
            path: pathPractice(current.id),
          });
          if (!instructions.ok) return instructions;
          if (instructions.value.memorySources.length)
            session.data.memory_sources = instructions.value.memorySources;
          if (instructions.value.pathMemorySources?.length)
            session.data.path_memory_sources = instructions.value.pathMemorySources;
          if (instructions.value.preferenceIds.length)
            session.data.memory_preference_ids = instructions.value.preferenceIds;
          if (instructions.value.contextNoteIds.length)
            session.data.context_note_ids = instructions.value.contextNoteIds;
        } catch {
          return storageError;
        }
      }
      const result = commit(
        { ...state, activeSince: Date.now(), activeSession: session.data },
        id,
        useNotes ? { startNotesRevision: current.notes_revision } : undefined,
        attachments.map(({ name, text }) => ({ name, text })),
      );
      if (result.ok) lastPracticeSequence = 0;
      return result;
    },
    pauseSession(id: SessionId, paused: boolean): Result<void> {
      if (!paused && state.activeSession?.id === id) {
        const expiration = expirePracticeSession();
        if (!expiration.ok) return expiration;
        if (expiration.value) return expiredPause;
      }
      return setPracticePaused(id, paused);
    },
    resumePractice(id: SessionId): Result<void> {
      const session = state.activeSession;
      if (session?.id !== id || session.status !== 'paused')
        return {
          ok: false,
          error: { code: 'cancelled', message: 'This session is no longer paused.' },
        };
      // Leave expiry to the practice runtime so it can release audio and offer available recap turns.
      if (practiceLimitReached(session, elapsed(session), Date.now())) return expiredPause;
      if (foregroundInUse())
        return { ok: false, error: { code: 'interaction_busy', message: foregroundBusyMessage } };
      return setPracticePaused(id, false);
    },
    endSession: (id: SessionId, partial = false) => closeSession(id, 'completed', partial),
    interruptSession: (id: SessionId) => closeSession(id, 'interrupted', true),
    interruptPractice(): Result<SessionId | null> {
      const session = state.activeSession;
      if (!session || !busy()) return { ok: true, value: null };
      return commit(closedPracticeState(session, 'interrupted'), session.id);
    },
    expirePracticeSession,
    recordPracticeTurn(id: SessionId, turn: PracticeTurn): Result<void> {
      const session = state.activeSession;
      if (
        !session?.connection ||
        session.id !== id ||
        session.status !== 'active' ||
        closingBoundary?.id === id
      )
        return {
          ok: false,
          error: { code: 'cancelled', message: 'The session is no longer active.' },
        };
      const parsed = practiceTurnSchema.safeParse(turn);
      if (!parsed.success)
        return {
          ok: false,
          error: { code: 'invalid_input', message: 'The practice turn was invalid.' },
        };
      if (turn.sequence !== lastPracticeSequence + 1)
        return {
          ok: false,
          error: {
            code: 'revision_conflict',
            message: 'The practice turn arrived out of sequence.',
          },
        };
      const seconds = elapsed(session);
      const result = commit(
        {
          ...state,
          activeSince:
            (state.activeSince ?? Date.now()) + (seconds - session.active_seconds) * 1000,
          activeSession: {
            ...session,
            active_seconds: seconds,
            source_revision: turn.sequence,
            finalized_user_turn_count:
              (session.finalized_user_turn_count ?? 0) + Number(turn.role === 'user'),
          },
        },
        undefined,
        session.save_transcript ? { turn: { id, turn: parsed.data } } : undefined,
      );
      if (result.ok) lastPracticeSequence = turn.sequence;
      return result;
    },
    updateRecap(
      id: SessionId,
      expectedSource: number,
      status: RecapStatus,
      recap?: Recap,
    ): Result<void> {
      const session = state.sessions.find((item) => item.id === id);
      if (
        !session?.connection ||
        (session.source_revision ?? 0) !== expectedSource ||
        session.recap ||
        session.transcript_deleted
      )
        return {
          ok: false,
          error: { code: 'source_lost', message: 'The source for this recap changed.' },
        };
      const parsed = recap === undefined ? null : recapSchema.safeParse(recap);
      if (
        (status === 'ready') !== Boolean(recap) ||
        (parsed &&
          (!parsed.success ||
            session.recap_status !== 'pending' ||
            parsed.data.evidence_mode !==
              (session.save_transcript ? 'retained_turns' : 'validated_ephemeral') ||
            (!session.save_transcript &&
              (parsed.data.source_turn_sequences ||
                parsed.data.takeaway_sources ||
                parsed.data.expression_suggestion?.turn_sequence))))
      )
        return {
          ok: false,
          error: {
            code: 'invalid_input',
            message: 'The recap does not match this session’s source.',
          },
        };
      const updated: Session = {
        ...session,
        recap_status: status,
        recap: parsed?.data ?? null,
        ...(parsed ? { recap_version: 1 } : {}),
      };
      return commit(
        {
          ...state,
          sessions: state.sessions.map((item) => (item.id === id ? updated : item)),
          activeSession: state.activeSession?.id === id ? updated : state.activeSession,
        },
        undefined,
      );
    },
    reset() {
      if (!persistence) return commit(previewSnapshot(), undefined);
      if (state.resetPending) return { ok: true, value: undefined } as const;
      const result = commit({ ...emptySnapshot(), resetPending: true }, undefined);
      if (result.ok) activityGeneration++;
      return result;
    },
    finishReset(): Result<void> {
      if (!state.resetPending) return { ok: true, value: undefined };
      return commit({ ...state, resetPending: false }, undefined);
    },
  };
}
export type PreviewStore = ReturnType<typeof createPreviewStore>;
