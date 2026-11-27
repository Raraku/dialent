import { router } from 'expo-router';
import { Fragment, useState, type ReactNode } from 'react';
import type { AgentId, Intention, Result, Session } from '@/domain/contracts';
import type { HistoryPage, HistoryQuery } from '@/domain/history';
import { usePreview } from '@/preview/store';
import { ChoiceGroup } from '@/ui/controls';
import { AppText, Button, ErrorState } from '@/ui/primitives';
import { SessionCard } from './components';

const filters = [
  { value: 'all', label: 'All' },
  { value: 'build', label: 'Build' },
  { value: 'refresh', label: 'Refresh' },
  { value: 'prepare', label: 'Prepare' },
] as const;

function readWindow(
  read: (query: HistoryQuery) => Result<HistoryPage>,
  query: HistoryQuery,
  count: number,
): Result<HistoryPage> {
  const sessions: Session[] = [];
  let next: HistoryPage['next'] = null;
  for (let page = 0; page < count; page++) {
    const result = read(next ? { ...query, after: next } : query);
    if (!result.ok) return result;
    sessions.push(...result.value.sessions);
    next = result.value.next;
    if (!next) break;
  }
  return { ok: true, value: { sessions, next } };
}

export function SessionList({ agentId, emptyState }: { agentId?: AgentId; emptyState: ReactNode }) {
  const { agents, briefForSession, practiceHistory } = usePreview();
  const [filter, setFilter] = useState<Intention | 'all'>('all');
  const [pageCount, setPageCount] = useState(1);
  const [, setRetry] = useState(0);
  // Re-read the visible range after edits or removal so cards never retain stale sessions.
  const result = readWindow(
    practiceHistory,
    { ...(agentId ? { agentId } : {}), ...(filter === 'all' ? {} : { intention: filter }) },
    pageCount,
  );
  if (!result.ok)
    return (
      <ErrorState
        title="Could not open history"
        detail={result.error.message}
        onRetry={() => setRetry((attempt) => attempt + 1)}
      />
    );
  const { sessions, next } = result.value;
  if (filter === 'all' && !sessions.length) return emptyState;
  return (
    <>
      {
        <ChoiceGroup
          label="Filter by intention"
          compact
          value={filter}
          options={filters}
          onChange={(value) => {
            setFilter(value);
            setPageCount(1);
          }}
        />
      }
      {sessions.length ? (
        sessions.map((session, index) => {
          const agent = agents.find((item) => item.id === session.agent_id);
          const brief = briefForSession(session);
          const month = new Date(session.started_at).toLocaleDateString(undefined, {
            month: 'long',
            year: 'numeric',
          });
          const previous = sessions[index - 1];
          const previousMonth =
            previous &&
            new Date(previous.started_at).toLocaleDateString(undefined, {
              month: 'long',
              year: 'numeric',
            });
          return (
            <Fragment key={session.id}>
              {month !== previousMonth && (
                <AppText kind="caption" muted style={{ marginTop: 12, marginBottom: -12 }}>
                  {month}
                </AppText>
              )}
              <SessionCard
                key={session.id}
                session={session}
                agentName={brief?.name ?? agent?.brief.name ?? 'Conversation'}
                {...(brief && agent && agent.revision !== session.brief_revision
                  ? { historicalPurpose: brief.primary_objective }
                  : {})}
                onPress={() =>
                  router.push({
                    pathname: '/sessions/[sessionId]/recap',
                    params: { sessionId: session.id },
                  })
                }
              />
            </Fragment>
          );
        })
      ) : (
        <AppText muted>No conversations in this intention yet.</AppText>
      )}
      {next && (
        <Button
          label="Show more conversations"
          variant="secondary"
          onPress={() => setPageCount((value) => value + 1)}
        />
      )}
    </>
  );
}
