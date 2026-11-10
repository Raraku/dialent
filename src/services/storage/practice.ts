import {
  practiceTurnSchema,
  sessionSchema,
  type PracticeTurn,
  type Session,
  type SessionId,
} from '@/domain/contracts';
import type { PracticeContext } from '@/services/practice/context';
import { agentPromptHash } from '@/domain/agent-prompt';
import {
  historyPage,
  historyPageSize,
  type HistoryPage,
  type HistoryQuery,
} from '@/domain/history';
import type { LocalDatabase, SqlParameter } from './database';

export function readPracticeHistory(db: LocalDatabase, query: HistoryQuery): HistoryPage {
  const filters = ["status IN ('completed', 'interrupted')"];
  const values: SqlParameter[] = [];
  if (query.agentId) {
    filters.push('agent_id = ?');
    values.push(query.agentId);
  }
  if (query.intention) {
    filters.push("json_extract(record, '$.intention') = ?");
    values.push(query.intention);
  }
  if (query.after) {
    filters.push('(started_at, rowid) < (?, ?)');
    values.push(query.after.startedAt, query.after.rowId);
  }
  const rows = db.getAllSync<{ rowId: number; record: string }>(
    `SELECT rowid AS rowId, record FROM practice_sessions
     WHERE ${filters.join(' AND ')}
     ORDER BY started_at DESC, rowid DESC LIMIT ?`,
    ...values,
    historyPageSize + 1,
  );
  return historyPage(
    rows.map(({ rowId, record }) => ({ rowId, session: sessionSchema.parse(JSON.parse(record)) })),
  );
}

export function reconcilePracticeSessions(db: LocalDatabase) {
  db.runSync(`
    UPDATE practice_sessions
    SET status = 'interrupted', record = json_set(record, '$.status', 'interrupted', '$.paused_at', NULL, '$.source_partial', json('true'))
    WHERE status IN ('created', 'active', 'paused')
  `);
  db.runSync(`
    UPDATE practice_sessions SET record = json_set(record, '$.recap_status',
      CASE WHEN save_transcript = 1 THEN 'failed_retryable' ELSE 'unavailable_source_lost' END)
    WHERE json_extract(record, '$.recap_status') = 'pending'
      OR (save_transcript = 0 AND json_extract(record, '$.recap_status') = 'failed_retryable')
  `);
}

export function readPracticeSessions(db: LocalDatabase): Session[] {
  return db
    .getAllSync<{ record: string }>(
      'SELECT record FROM practice_sessions ORDER BY started_at DESC, rowid DESC',
    )
    .map(({ record }) => sessionSchema.parse(JSON.parse(record)));
}

export function savePracticeSession(db: LocalDatabase, session: Session) {
  const record = sessionSchema.parse(session);
  db.runSync(
    `
    INSERT INTO practice_sessions (
      id, agent_id, brief_revision, notes_revision, started_at, status, save_transcript, record
    ) VALUES (?, ?, ?, (SELECT notes_revision FROM agents WHERE id = ?), ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET status = excluded.status,
      save_transcript = excluded.save_transcript, record = excluded.record
  `,
    record.id,
    record.agent_id,
    record.brief_revision,
    record.agent_id,
    record.started_at,
    record.status,
    Number(record.save_transcript),
    JSON.stringify(record),
  );
}

export function readPracticeContext(db: LocalDatabase, id: SessionId): PracticeContext | null {
  const row = db.getFirstSync<PracticeContext & { configHash: string | null }>(
    `
    SELECT b.compiled_prompt AS compiledPrompt, b.config_hash AS configHash,
      CASE WHEN json_extract(s.record, '$.use_notes') = 1 THEN n.notes ELSE '' END AS notes
    FROM practice_sessions s
    JOIN brief_revisions b ON (b.agent_id, b.revision) = (s.agent_id, s.brief_revision)
    JOIN notes_revisions n ON (n.agent_id, n.revision) = (s.agent_id, s.notes_revision)
    WHERE s.id = ?
  `,
    id,
  );
  if (!row || row.configHash !== agentPromptHash(row.compiledPrompt)) return null;
  const { compiledPrompt, notes } = row;
  return { compiledPrompt, notes };
}

export function insertPracticeTurn(db: LocalDatabase, id: SessionId, turn: PracticeTurn) {
  const { sequence, role, text, delivery } = practiceTurnSchema.parse(turn);
  db.runSync(
    'INSERT INTO practice_turns (session_id, sequence, role, text, delivery) VALUES (?, ?, ?, ?, ?)',
    id,
    sequence,
    role,
    text,
    delivery,
  );
}

export function readPracticeTurns(db: LocalDatabase, id: SessionId): PracticeTurn[] {
  return db
    .getAllSync(
      'SELECT sequence, role, text, delivery FROM practice_turns WHERE session_id = ? ORDER BY sequence',
      id,
    )
    .map((row) => practiceTurnSchema.parse(row));
}
