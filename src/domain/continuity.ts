import type { Agent, Session } from './contracts';

/** A suggestion may only come from this agent's current memory boundary. */
export function nextFocus(agent: Agent, sessions: readonly Session[]) {
  const eligible = sessions
    .filter(
      (session) =>
        session.agent_id === agent.id &&
        session.memory_epoch === agent.memory_epoch &&
        session.recap !== null &&
        (session.status === 'completed' || session.status === 'interrupted'),
    )
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
  const latest = eligible[0];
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
