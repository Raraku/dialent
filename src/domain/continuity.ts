import {
  maxMemoryPreferences,
  maxContextNotes,
  type Agent,
  type ContextNote,
  type ContextNoteId,
  type MemoryPreference,
  type MemoryPreferenceId,
  type MemorySource,
  type Recap,
  type Session,
  type SessionId,
} from './contracts';

type RecappedSession = Session & { recap: Recap };
export type RecapMemory = {
  source: MemorySource;
  coverage: Recap['coverage'];
  concepts: string[];
  questions: string[];
};

function inCurrentMemory(agent: Agent, session: Session) {
  return (
    session.agent_id === agent.id &&
    session.memory_epoch === agent.memory_epoch &&
    session.brief_revision <= agent.revision &&
    (session.status === 'completed' || session.status === 'interrupted')
  );
}

export function canRememberPreference(agent: Agent | undefined, session: Session) {
  return Boolean(
    agent &&
    !agent.archived &&
    inCurrentMemory(agent, session) &&
    session.connection &&
    session.finalized_user_turn_count,
  );
}

export type RememberedPreference = MemoryPreference & { source: SessionId };

export function agentPreferences(
  agent: Agent,
  sessions: readonly Session[],
  ids?: readonly MemoryPreferenceId[],
): RememberedPreference[] {
  const available = sessions
    .filter((session) => inCurrentMemory(agent, session) && session.saved_preferences?.length)
    .flatMap((session) =>
      session.saved_preferences!.map((item) => ({ ...item, source: session.id })),
    )
    .sort((a, b) => b.saved_at.localeCompare(a.saved_at));
  if (!ids) return available.slice(0, maxMemoryPreferences);
  const byId = new Map(available.map((item) => [item.id, item]));
  const pinned = ids.flatMap((id) => byId.get(id) ?? []);
  return pinned.length === ids.length ? pinned : [];
}

export function agentContextNotes(
  agent: Agent,
  sessions: readonly Session[],
  ids?: readonly ContextNoteId[],
): (ContextNote & { source: SessionId })[] {
  const available = sessions
    .filter((session) => inCurrentMemory(agent, session))
    .flatMap((session) =>
      (session.context_notes ?? []).map((item) => ({ ...item, source: session.id })),
    )
    .sort((a, b) => b.saved_at.localeCompare(a.saved_at));
  if (!ids) return available.slice(0, maxContextNotes);
  const pinned = ids.flatMap((id) => available.find((item) => item.id === id) ?? []);
  return pinned.length === ids.length ? pinned : [];
}

/** A suggestion may only come from this agent's current memory boundary. */
function eligibleRecaps(agent: Agent, sessions: readonly Session[]) {
  return sessions
    .filter(
      (session): session is RecappedSession =>
        inCurrentMemory(agent, session) && session.recap !== null,
    )
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
}

function memoryFromRecap(session: RecappedSession): RecapMemory {
  const shortItems = (items: string[]) =>
    items
      .filter((item) => !session.forgotten_memory?.includes(item))
      .slice(0, 2)
      .map((item) => (item.length <= 160 ? item : `${item.slice(0, 159).trimEnd()}…`));
  return {
    source: { session_id: session.id, recap_version: session.recap_version ?? 1 },
    coverage: session.recap.coverage,
    concepts: shortItems(session.recap.covered),
    questions: shortItems(session.recap.revisit_questions),
  };
}

/** Project from saved summaries. A session can use only the exact sources it started with. */
export function agentMemory(
  agent: Agent,
  sessions: readonly Session[],
  sources?: readonly MemorySource[],
): RecapMemory[] {
  const eligible = eligibleRecaps(agent, sessions);
  if (sources) {
    const matched = sources.flatMap(({ session_id, recap_version }) => {
      const session = eligible.find(
        (item) => item.id === session_id && (item.recap_version ?? 1) === recap_version,
      );
      return session ? [memoryFromRecap(session)] : [];
    });
    return matched.length === sources.length ? matched : [];
  }
  return eligible
    .filter((session) => {
      const memory = memoryFromRecap(session);
      return memory.concepts.length > 0 || memory.questions.length > 0;
    })
    .slice(0, 3)
    .map(memoryFromRecap);
}

export function nextFocus(agent: Agent, sessions: readonly Session[]) {
  const latest = eligibleRecaps(agent, sessions)[0];
  if (latest?.recap) {
    return {
      focus: latest.recap.next_conversation,
      source: 'recap' as const,
      label:
        latest.recap.coverage === 'partial'
          ? 'From a partial conversation'
          : 'From your last conversation',
    };
  }
  return {
    focus: agent.brief.first_conversation.focus,
    source: 'brief' as const,
    label: "From your agent's purpose",
  };
}
