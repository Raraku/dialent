import type { AgentId, Intention, Session } from './contracts';

export const historyPageSize = 12;

type HistoryCursor = { startedAt: string; rowId: number };
export type HistoryQuery = { agentId?: AgentId; intention?: Intention; after?: HistoryCursor };
export type HistoryPage = { sessions: Session[]; next: HistoryCursor | null };

type HistoryRow = { session: Session; rowId: number };

export function historyPage(rows: HistoryRow[]): HistoryPage {
  const visible = rows.slice(0, historyPageSize);
  const last = visible.at(-1);
  return {
    sessions: visible.map(({ session }) => session),
    next:
      last && rows.length > historyPageSize
        ? { startedAt: last.session.started_at, rowId: last.rowId }
        : null,
  };
}

export function previewHistory(sessions: readonly Session[], query: HistoryQuery): HistoryPage {
  const { agentId, intention, after } = query;
  const rows = sessions
    .map((session, index) => ({ session, rowId: sessions.length - index }))
    .filter(
      ({ session, rowId }) =>
        (session.status === 'completed' || session.status === 'interrupted') &&
        (!agentId || session.agent_id === agentId) &&
        (!intention || session.intention === intention) &&
        (!after ||
          session.started_at < after.startedAt ||
          (session.started_at === after.startedAt && rowId < after.rowId)),
    )
    .sort((a, b) => b.session.started_at.localeCompare(a.session.started_at) || b.rowId - a.rowId);
  return historyPage(rows);
}
