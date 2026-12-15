import {
  agentPromptHash,
  agentPromptVersion,
  agentRendererVersion,
  compileAgentPrompt,
} from '@/domain/agent-prompt';
import { fieldOriginsSchema, type BriefConfiguration } from '@/domain/brief-revision';
import { savedAttachmentsSchema } from '@/domain/attachments';
import {
  agentBriefSchema,
  agentSchema,
  draftSummarySchema,
  type AgentId,
} from '@/domain/contracts';
import { draftDetailsSchema } from '@/domain/draft-guidance';
import { draftExpiryCutoff } from '@/domain/draft-expiry';
import { draftTranscriptSchema } from '@/domain/draft-transcript';
import { agentEditDraftSchema } from '@/domain/agent-edit';
import { pathSchema } from '@/domain/paths';
import { revisitScheduleSchema } from '@/domain/revisit';
import { inferenceActivityLimit, inferenceActivitySchema } from '@/services/inference/activity';
import {
  createAppStore,
  emptySnapshot,
  NotesRevisionConflict,
  AttachmentsChanged,
  PathRevisionConflict,
  type PreviewSnapshot,
  type StorePersistence,
} from '@/preview/model';
import { migrateDatabase, type LocalDatabase } from './database';
import {
  insertPracticeTurn,
  readPracticeContext,
  readPracticeHistory,
  readPracticeSessions,
  readPracticeTurns,
  reconcilePracticeSessions,
  savePracticeSession,
} from './practice';

type SettingsRow = {
  transcript_default: number;
  next_id: number;
  reset_pending: number;
  onboarding_complete: number;
};
type DraftRow = Omit<PreviewSnapshot['drafts'][number], 'details' | 'transcript'> & {
  details: string | null;
  transcript: string | null;
};
type AgentRow = Omit<PreviewSnapshot['agents'][number], 'brief' | 'archived' | 'attachments'> & {
  brief: string;
  archived: number;
  attachments: string;
};

function requireNotesRevision(db: LocalDatabase, id: AgentId, expected: number) {
  const row = db.getFirstSync<{ notes_revision: number }>(
    'SELECT notes_revision FROM agents WHERE id = ?',
    id,
  );
  if (row?.notes_revision !== expected) throw new NotesRevisionConflict();
}

function pruneRevisions(db: LocalDatabase, agentId?: AgentId) {
  const scope = agentId ? 'agent_id = ? AND' : '';
  const values = agentId ? [agentId] : [];
  db.runSync(
    `DELETE FROM brief_revisions AS b WHERE ${scope}
     NOT EXISTS (SELECT 1 FROM agents a WHERE (a.id, a.revision) = (b.agent_id, b.revision))
     AND NOT EXISTS (SELECT 1 FROM agent_edit_drafts e WHERE (e.agent_id, e.base_revision) = (b.agent_id, b.revision))
     AND NOT EXISTS (SELECT 1 FROM practice_sessions s WHERE (s.agent_id, s.brief_revision) = (b.agent_id, b.revision))`,
    ...values,
  );
  db.runSync(
    `DELETE FROM notes_revisions AS n WHERE ${scope}
     NOT EXISTS (SELECT 1 FROM agents a WHERE (a.id, a.notes_revision) = (n.agent_id, n.revision))
     AND NOT EXISTS (SELECT 1 FROM practice_sessions s WHERE (s.agent_id, s.notes_revision) = (n.agent_id, n.revision))`,
    ...values,
  );
}

function readLocalLibrary(db: LocalDatabase) {
  const settings = db.getFirstSync<SettingsRow>(
    'SELECT transcript_default, next_id, reset_pending, onboarding_complete FROM settings WHERE id = 1',
  );
  if (!settings) throw new Error('Local settings were missing.');
  const snapshot: PreviewSnapshot = {
    ...emptySnapshot(),
    paths: db
      .getAllSync<{ record: string }>('SELECT record FROM paths ORDER BY rowid')
      .map(({ record }) => pathSchema.parse(JSON.parse(record))),
    sessions: readPracticeSessions(db),
    transcriptDefault: settings.transcript_default === 1,
    onboardingComplete: settings.onboarding_complete === 1,
    resetPending: settings.reset_pending === 1,
    inferenceActivity: db
      .getAllSync<{ record: string }>(
        'SELECT record FROM inference_activity ORDER BY id DESC LIMIT ?',
        inferenceActivityLimit,
      )
      .flatMap(({ record }) => {
        const parsed = inferenceActivitySchema.safeParse(JSON.parse(record));
        return parsed.success ? [parsed.data] : [];
      }),
    agentEdits: Object.fromEntries(
      db
        .getAllSync<{ agent_id: string; record: string }>(
          'SELECT agent_id, record FROM agent_edit_drafts',
        )
        .map(({ agent_id, record }) => [agent_id, agentEditDraftSchema.parse(JSON.parse(record))]),
    ),
    revisitSchedules: Object.fromEntries(
      db
        .getAllSync<{ agent_id: string; record: string }>(
          'SELECT agent_id, record FROM revisit_schedules',
        )
        .map(({ agent_id, record }) => [agent_id, revisitScheduleSchema.parse(JSON.parse(record))]),
    ),
    drafts: db
      .getAllSync<DraftRow>(
        `SELECT d.*, t.messages AS transcript FROM drafts d
         LEFT JOIN draft_transcripts t ON t.draft_id = d.id ORDER BY d.updated_at`,
      )
      .map(({ notes, details, transcript, ...row }) => ({
        ...draftSummarySchema.parse(row),
        notes,
        ...(details === null ? {} : { details: draftDetailsSchema.parse(JSON.parse(details)) }),
        ...(transcript === null
          ? {}
          : { transcript: draftTranscriptSchema.parse(JSON.parse(transcript)) }),
      })),
    agents: db
      .getAllSync<AgentRow>(
        `
      SELECT a.id, a.revision, a.notes_revision, a.archived, a.memory_epoch, a.last_discussed_at,
        a.attachments, b.brief, n.notes
      FROM agents a JOIN brief_revisions b ON (b.agent_id, b.revision) = (a.id, a.revision)
      JOIN notes_revisions n ON (n.agent_id, n.revision) = (a.id, a.notes_revision)
      ORDER BY a.rowid
    `,
      )
      .map(({ brief, archived, attachments, ...row }) => {
        const files = savedAttachmentsSchema.parse(JSON.parse(attachments));
        return agentSchema.parse({
          ...row,
          brief: JSON.parse(brief),
          archived: archived === 1,
          ...(files.length ? { attachments: files } : {}),
        });
      }),
    briefRevisions: Object.fromEntries(
      db
        .getAllSync<{ agent_id: string; revision: number; brief: string }>(
          'SELECT agent_id, revision, brief FROM brief_revisions',
        )
        .map(({ agent_id, revision, brief }) => [
          `${agent_id}:${revision}`,
          agentBriefSchema.parse(JSON.parse(brief)),
        ]),
    ),
  };
  const agents = new Set(snapshot.agents.map(({ id }) => id));
  const modules = snapshot.paths.flatMap((path) => path.modules.map(({ agentId }) => agentId));
  if (new Set(modules).size !== modules.length || modules.some((id) => !agents.has(id)))
    throw new Error('Saved paths contain invalid agent references.');
  return { settings, snapshot };
}

export function openLocalLibrary(db: LocalDatabase, now = new Date()) {
  db.execSync('PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;');
  const expiry = draftExpiryCutoff(now);
  let restored: ReturnType<typeof readLocalLibrary> | undefined;
  db.withTransactionSync(() => {
    migrateDatabase(db);
    db.runSync('DELETE FROM drafts WHERE updated_at < ?', expiry);
    db.runSync('DELETE FROM agent_edit_drafts WHERE updated_at < ?', expiry);
    pruneRevisions(db);
    reconcilePracticeSessions(db);
    restored = readLocalLibrary(db);
  });
  if (!restored) throw new Error('The local library could not be restored.');
  const { settings, snapshot } = restored;

  const persistence: StorePersistence = {
    nextId: settings.next_id,
    activatedAgent(draftId, revision) {
      return db.getFirstSync<{ agent_id: AgentId }>(
        'SELECT agent_id FROM activations WHERE draft_id = ? AND revision = ?',
        draftId,
        revision,
      )?.agent_id;
    },
    briefConfiguration(agentId, revision) {
      const row = db.getFirstSync<
        Omit<BriefConfiguration, 'fieldOrigins'> & { origins: string | null }
      >(
        `SELECT revision, compiled_prompt AS compiledPrompt, config_hash AS configHash, template_version AS templateVersion,
          renderer_version AS rendererVersion, drafting_model AS draftingModel, created_at AS createdAt, field_origins AS origins
          FROM brief_revisions WHERE agent_id = ? AND revision = ?`,
        agentId,
        revision,
      );
      if (!row || row.configHash !== agentPromptHash(row.compiledPrompt)) return null;
      const { origins, ...configuration } = row;
      const parsed = fieldOriginsSchema.safeParse(origins === null ? null : JSON.parse(origins));
      return { ...configuration, fieldOrigins: parsed.success ? parsed.data : null };
    },
    practiceContext: (id) => readPracticeContext(db, id),
    practiceHistory: (query) => readPracticeHistory(db, query),
    practiceTurns: (id) => readPracticeTurns(db, id),
    save(
      previous,
      next,
      nextId,
      {
        activation,
        pathActivation,
        pathSource,
        pathRevisions,
        revision,
        turn,
        purgeTranscript,
        purgeTranscripts,
        removeSession,
        activity,
        startNotesRevision,
      } = {},
    ) {
      if (
        previous.drafts === next.drafts &&
        previous.agentEdits === next.agentEdits &&
        previous.inferenceActivity === next.inferenceActivity &&
        previous.agents === next.agents &&
        previous.paths === next.paths &&
        previous.transcriptDefault === next.transcriptDefault &&
        previous.onboardingComplete === next.onboardingComplete &&
        previous.activeSession === next.activeSession &&
        previous.sessions === next.sessions &&
        previous.revisitSchedules === next.revisitSchedules &&
        previous.resetPending === next.resetPending
      )
        return;
      db.withTransactionSync(() => {
        const prune = new Set<AgentId>();
        if (
          pathActivation &&
          db.getFirstSync<{ revision: number }>(
            'SELECT revision FROM drafts WHERE id = ?',
            pathActivation.id,
          )?.revision !== pathActivation.revision
        )
          throw new PathRevisionConflict();
        if (
          pathSource &&
          !db.getFirstSync(
            'SELECT id FROM agents WHERE id = ? AND revision = ? AND archived = 0',
            pathSource.id,
            pathSource.revision,
          )
        )
          throw new PathRevisionConflict();
        db.runSync(
          'UPDATE settings SET transcript_default = ?, next_id = ?, reset_pending = ?, onboarding_complete = ? WHERE id = 1',
          Number(next.transcriptDefault),
          nextId,
          Number(next.resetPending),
          Number(next.onboardingComplete),
        );
        if (next.resetPending && !previous.resetPending) {
          db.runSync('UPDATE endpoint_config SET legacy_pending = 0, record = NULL WHERE id = 1');
          db.runSync('UPDATE settings SET firecrawl_enabled = 0 WHERE id = 1');
        }
        if (activity) {
          db.runSync(
            'INSERT INTO inference_activity (record) VALUES (?)',
            JSON.stringify(activity),
          );
          db.runSync(
            `DELETE FROM inference_activity WHERE id <=
             (SELECT id FROM inference_activity ORDER BY id DESC LIMIT 1 OFFSET ?)`,
            inferenceActivityLimit,
          );
        } else if (previous.inferenceActivity !== next.inferenceActivity) {
          db.runSync('DELETE FROM inference_activity');
        }
        for (const draft of previous.drafts) {
          if (!next.drafts.some(({ id }) => id === draft.id))
            db.runSync('DELETE FROM drafts WHERE id = ?', draft.id);
        }
        for (const draft of next.drafts) {
          const before = previous.drafts.find(({ id }) => id === draft.id);
          if (before === draft) continue;
          db.runSync(
            `
            INSERT INTO drafts (id, revision, opening_goal, notes, details, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET revision = excluded.revision,
              opening_goal = excluded.opening_goal, notes = excluded.notes,
              details = excluded.details, updated_at = excluded.updated_at
          `,
            draft.id,
            draft.revision,
            draft.opening_goal,
            draft.notes,
            draft.details ? JSON.stringify(draft.details) : null,
            draft.updated_at,
          );
          if (draft.transcript && draft.transcript !== before?.transcript)
            db.runSync(
              `INSERT INTO draft_transcripts (draft_id, messages) VALUES (?, ?)
               ON CONFLICT (draft_id) DO UPDATE SET messages = excluded.messages`,
              draft.id,
              JSON.stringify(draft.transcript),
            );
          if (before?.transcript && !draft.transcript)
            db.runSync('DELETE FROM draft_transcripts WHERE draft_id = ?', draft.id);
        }
        for (const agent of previous.agents) {
          if (!next.agents.some(({ id }) => id === agent.id))
            db.runSync('DELETE FROM agents WHERE id = ?', agent.id);
        }
        for (const agent of next.agents) {
          const before = previous.agents.find(({ id }) => id === agent.id);
          if (before === agent) continue;
          if (
            pathSource &&
            !before &&
            db.getFirstSync('SELECT id FROM agents WHERE id = ?', agent.id)
          )
            throw new PathRevisionConflict();
          if (before) requireNotesRevision(db, agent.id, before.notes_revision);
          const changedNotes = before?.notes_revision !== agent.notes_revision;
          if (before && (before.revision !== agent.revision || changedNotes)) prune.add(agent.id);
          db.runSync(
            `
            INSERT INTO agents (id, revision, notes_revision, archived, memory_epoch, last_discussed_at)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET revision = excluded.revision,
              notes_revision = excluded.notes_revision, archived = excluded.archived,
              memory_epoch = excluded.memory_epoch, last_discussed_at = excluded.last_discussed_at
          `,
            agent.id,
            agent.revision,
            agent.notes_revision,
            Number(agent.archived),
            agent.memory_epoch,
            agent.last_discussed_at,
          );
          if (!before || before.revision !== agent.revision) {
            const compiledPrompt = compileAgentPrompt(agent.brief);
            const metadata =
              revision?.agentId === agent.id
                ? revision
                : pathRevisions?.find(({ agentId }) => agentId === agent.id);
            db.runSync(
              `
              INSERT INTO brief_revisions (
                agent_id, revision, brief, compiled_prompt, template_version, field_origins,
                renderer_version, drafting_model, config_hash, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `,
              agent.id,
              agent.revision,
              JSON.stringify(agent.brief),
              compiledPrompt,
              agentPromptVersion,
              metadata ? JSON.stringify(metadata.fieldOrigins) : null,
              agentRendererVersion,
              metadata?.draftingModel ?? null,
              agentPromptHash(compiledPrompt),
              new Date().toISOString(),
            );
          }
          if (changedNotes)
            db.runSync(
              'INSERT INTO notes_revisions VALUES (?, ?, ?)',
              agent.id,
              agent.notes_revision,
              agent.notes,
            );
          if (agent.attachments !== before?.attachments) {
            const existing = db.getFirstSync<{ attachments: string }>(
              'SELECT attachments FROM agents WHERE id = ?',
              agent.id,
            );
            if (existing?.attachments !== JSON.stringify(before?.attachments ?? []))
              throw new AttachmentsChanged();
            db.runSync(
              'UPDATE agents SET attachments = ? WHERE id = ?',
              JSON.stringify(agent.attachments ?? []),
              agent.id,
            );
          }
        }
        if (previous.paths !== next.paths) {
          for (const before of previous.paths) {
            const path = next.paths.find(({ id }) => id === before.id);
            if (path === before) continue;
            if (
              db.getFirstSync<{ revision: number }>(
                'SELECT revision FROM paths WHERE id = ?',
                before.id,
              )?.revision !== before.revision
            )
              throw new PathRevisionConflict();
            if (path)
              db.runSync(
                'UPDATE paths SET revision = ?, record = ? WHERE id = ?',
                path.revision,
                JSON.stringify(path),
                path.id,
              );
            else db.runSync('DELETE FROM paths WHERE id = ?', before.id);
          }
          for (const path of next.paths) {
            if (previous.paths.some(({ id }) => id === path.id)) continue;
            db.runSync(
              'INSERT INTO paths (id, revision, record) VALUES (?, ?, ?)',
              path.id,
              path.revision,
              JSON.stringify(path),
            );
          }
        }
        if (previous.agentEdits !== next.agentEdits) {
          for (const { id } of next.agents) {
            const draft = next.agentEdits[id];
            const before = previous.agentEdits[id];
            if (draft === before) continue;
            if (before && before.baseRevision !== draft?.baseRevision) prune.add(id);
            if (draft)
              db.runSync(
                `INSERT INTO agent_edit_drafts VALUES (?, ?, ?, ?) ON CONFLICT (agent_id)
                 DO UPDATE SET base_revision = excluded.base_revision, updated_at = excluded.updated_at, record = excluded.record`,
                id,
                draft.baseRevision,
                draft.updatedAt,
                JSON.stringify(draft),
              );
            else db.runSync('DELETE FROM agent_edit_drafts WHERE agent_id = ?', id);
          }
        }
        if (previous.revisitSchedules !== next.revisitSchedules) {
          for (const agent of next.agents) {
            const schedule = next.revisitSchedules[agent.id];
            if (schedule === previous.revisitSchedules[agent.id]) continue;
            if (schedule)
              db.runSync(
                `INSERT INTO revisit_schedules VALUES (?, ?) ON CONFLICT (agent_id)
                 DO UPDATE SET record = excluded.record`,
                agent.id,
                JSON.stringify(schedule),
              );
            else db.runSync('DELETE FROM revisit_schedules WHERE agent_id = ?', agent.id);
          }
        }
        if (activation)
          db.runSync(
            'INSERT INTO activations VALUES (?, ?, ?)',
            activation.draftId,
            activation.revision,
            activation.agentId,
          );
        if (purgeTranscript)
          db.runSync('DELETE FROM practice_turns WHERE session_id = ?', purgeTranscript);
        for (const id of purgeTranscripts ?? [])
          db.runSync('DELETE FROM practice_turns WHERE session_id = ?', id);
        if (removeSession)
          db.runSync('DELETE FROM practice_sessions WHERE id = ?', removeSession.id);
        if (previous.activeSession !== next.activeSession && next.activeSession?.connection) {
          if (startNotesRevision !== undefined)
            requireNotesRevision(db, next.activeSession.agent_id, startNotesRevision);
          savePracticeSession(db, next.activeSession);
        }
        if (previous.sessions !== next.sessions) {
          const before = new Set(previous.sessions);
          for (const session of next.sessions)
            if (session.connection && session !== next.activeSession && !before.has(session))
              savePracticeSession(db, session);
        }
        if (turn) insertPracticeTurn(db, turn.id, turn.turn);
        if (removeSession) prune.add(removeSession.agentId);
        for (const id of prune) pruneRevisions(db, id);
      });
    },
  };

  return createAppStore(snapshot, persistence);
}
