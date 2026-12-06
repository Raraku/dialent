import { agentPromptHash } from '@/domain/agent-prompt';
import { maxDraftTranscriptMessages } from '@/domain/draft-transcript';

export type SqlParameter = string | number | null;

export interface LocalDatabase {
  execSync(sql: string): void;
  getFirstSync<T>(sql: string, ...params: SqlParameter[]): T | null;
  getAllSync<T>(sql: string, ...params: SqlParameter[]): T[];
  runSync(sql: string, ...params: SqlParameter[]): unknown;
  withTransactionSync(operation: () => void): void;
}

export function migrateDatabase(db: LocalDatabase) {
  // The caller validates the restored library before committing this migration.
  const version = db.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version;
  if (version === 17) return;
  if (version === undefined || version < 0 || version > 17)
    throw new Error('Unsupported local database version.');
  if (version === 0)
    db.execSync(`
      CREATE TABLE settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        transcript_default INTEGER NOT NULL CHECK (transcript_default IN (0, 1)),
        next_id INTEGER NOT NULL CHECK (next_id >= 0)
      );
      INSERT INTO settings VALUES (1, 0, 0);

      CREATE TABLE drafts (
        id TEXT PRIMARY KEY NOT NULL,
        revision INTEGER NOT NULL CHECK (revision > 0),
        opening_goal TEXT NOT NULL CHECK (length(opening_goal) BETWEEN 1 AND 4000),
        notes TEXT NOT NULL CHECK (length(notes) <= 20000),
        details TEXT CHECK (details IS NULL OR json_valid(details)),
        updated_at TEXT NOT NULL
      );

      CREATE TABLE agents (
        id TEXT PRIMARY KEY NOT NULL,
        revision INTEGER NOT NULL CHECK (revision > 0),
        notes_revision INTEGER NOT NULL CHECK (notes_revision > 0),
        archived INTEGER NOT NULL CHECK (archived IN (0, 1)),
        memory_epoch INTEGER NOT NULL CHECK (memory_epoch >= 0),
        last_discussed_at TEXT,
        FOREIGN KEY (id, revision) REFERENCES brief_revisions(agent_id, revision)
          DEFERRABLE INITIALLY DEFERRED,
        FOREIGN KEY (id, notes_revision) REFERENCES notes_revisions(agent_id, revision)
          DEFERRABLE INITIALLY DEFERRED
      );

      CREATE TABLE brief_revisions (
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL CHECK (revision > 0),
        brief TEXT NOT NULL CHECK (json_valid(brief)),
        compiled_prompt TEXT NOT NULL,
        template_version INTEGER NOT NULL CHECK (template_version > 0),
        PRIMARY KEY (agent_id, revision)
      );

      CREATE TABLE notes_revisions (
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        revision INTEGER NOT NULL CHECK (revision > 0),
        notes TEXT NOT NULL CHECK (length(notes) <= 20000),
        PRIMARY KEY (agent_id, revision)
      );

    `);

  if (version < 2)
    db.execSync(`
      CREATE TABLE activations (
        draft_id TEXT PRIMARY KEY NOT NULL,
        revision INTEGER NOT NULL CHECK (revision > 0),
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE
      );

    `);
  if (version < 3)
    db.execSync(`
      ALTER TABLE brief_revisions ADD COLUMN field_origins TEXT
        CHECK (field_origins IS NULL OR json_valid(field_origins));
    `);
  if (version < 4)
    db.execSync(`
      CREATE TABLE practice_sessions (
        id TEXT PRIMARY KEY NOT NULL,
        agent_id TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        brief_revision INTEGER NOT NULL,
        notes_revision INTEGER NOT NULL,
        started_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('created', 'active', 'paused', 'completed', 'interrupted')),
        save_transcript INTEGER NOT NULL CHECK (save_transcript IN (0, 1)),
        record TEXT NOT NULL CHECK (json_valid(record) AND json_extract(record, '$.status') = status),
        UNIQUE (id, save_transcript),
        FOREIGN KEY (agent_id, brief_revision) REFERENCES brief_revisions(agent_id, revision),
        FOREIGN KEY (agent_id, notes_revision) REFERENCES notes_revisions(agent_id, revision)
      );
      CREATE INDEX practice_sessions_agent_started ON practice_sessions(agent_id, started_at DESC);

      CREATE TABLE practice_turns (
        session_id TEXT NOT NULL,
        retained INTEGER NOT NULL DEFAULT 1 CHECK (retained = 1),
        sequence INTEGER NOT NULL CHECK (sequence > 0),
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 4000),
        delivery TEXT NOT NULL CHECK (
          (role = 'user' AND delivery = 'final') OR
          (role = 'assistant' AND delivery IN ('spoken', 'interrupted'))
        ),
        PRIMARY KEY (session_id, sequence),
        FOREIGN KEY (session_id, retained) REFERENCES practice_sessions(id, save_transcript) ON DELETE CASCADE
      );
    `);
  if (version < 5)
    db.execSync(`
      CREATE TABLE revisit_schedules (
        agent_id TEXT PRIMARY KEY NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        record TEXT NOT NULL CHECK (json_valid(record))
      );
    `);
  if (version < 6)
    db.execSync(`
      ALTER TABLE settings ADD COLUMN reset_pending INTEGER NOT NULL DEFAULT 0 CHECK (reset_pending IN (0, 1));
    `);
  if (version < 7)
    db.execSync(`
      CREATE TABLE agent_edit_drafts (
        agent_id TEXT PRIMARY KEY NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
        base_revision INTEGER NOT NULL,
        updated_at TEXT NOT NULL,
        record TEXT NOT NULL CHECK (json_valid(record) AND json_extract(record, '$.baseRevision') = base_revision),
        FOREIGN KEY (agent_id, base_revision) REFERENCES brief_revisions(agent_id, revision)
          DEFERRABLE INITIALLY DEFERRED
      );
    `);
  if (version < 8)
    db.execSync(`
      CREATE TABLE inference_activity (
        id INTEGER PRIMARY KEY,
        record TEXT NOT NULL CHECK (json_valid(record))
      );
    `);
  if (version < 9) {
    db.execSync(`
      ALTER TABLE brief_revisions ADD COLUMN renderer_version INTEGER NOT NULL DEFAULT 1 CHECK (renderer_version > 0);
      ALTER TABLE brief_revisions ADD COLUMN drafting_model TEXT CHECK (drafting_model IS NULL OR length(drafting_model) BETWEEN 1 AND 200);
      ALTER TABLE brief_revisions ADD COLUMN config_hash TEXT
        CHECK (config_hash IS NULL OR (length(config_hash) = 64 AND config_hash NOT GLOB '*[^0-9a-f]*'));
      ALTER TABLE brief_revisions ADD COLUMN created_at TEXT;
    `);
    const revisions = db.getAllSync<{
      agent_id: string;
      revision: number;
      compiled_prompt: string;
    }>('SELECT agent_id, revision, compiled_prompt FROM brief_revisions');
    for (const revision of revisions)
      db.runSync(
        'UPDATE brief_revisions SET config_hash = ? WHERE agent_id = ? AND revision = ?',
        agentPromptHash(revision.compiled_prompt),
        revision.agent_id,
        revision.revision,
      );
  }
  if (version < 10) {
    db.execSync(`
      CREATE TABLE endpoint_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        legacy_pending INTEGER NOT NULL CHECK (legacy_pending IN (0, 1)),
        record TEXT CHECK (record IS NULL OR (legacy_pending = 0 AND json_valid(record)))
      );
    `);
    // A new installation has no authority to use Keychain entries left by an old one.
    db.runSync(
      'INSERT INTO endpoint_config (id, legacy_pending) VALUES (1, ?)',
      Number(version > 0),
    );
  }
  if (version < 11)
    db.execSync(`
      DROP INDEX practice_sessions_agent_started;
      CREATE INDEX practice_sessions_agent_started ON practice_sessions(agent_id, started_at);
      CREATE INDEX IF NOT EXISTS practice_sessions_started ON practice_sessions(started_at);
    `);
  if (version < 12)
    db.execSync(`
    CREATE TABLE draft_transcripts (
      draft_id TEXT PRIMARY KEY NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
      messages TEXT NOT NULL CHECK (json_valid(messages) AND json_type(messages) = 'array'
        AND json_array_length(messages) <= ${maxDraftTranscriptMessages})
    );
  `);
  const settingsColumns = db.getAllSync<{ name: string }>('PRAGMA table_info(settings)');
  if (!settingsColumns.some((column) => column.name === 'onboarding_complete'))
    db.execSync(
      'ALTER TABLE settings ADD COLUMN onboarding_complete INTEGER NOT NULL DEFAULT 0 CHECK (onboarding_complete IN (0, 1));',
    );
  if (version < 14)
    db.execSync(`
      CREATE TABLE practice_turns_v14 (
        session_id TEXT NOT NULL,
        retained INTEGER NOT NULL DEFAULT 1 CHECK (retained = 1),
        sequence INTEGER NOT NULL CHECK (sequence > 0),
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        text TEXT NOT NULL CHECK (length(text) > 0 AND (role = 'assistant' OR length(text) <= 4000)),
        delivery TEXT NOT NULL CHECK (
          (role = 'user' AND delivery = 'final') OR
          (role = 'assistant' AND delivery IN ('spoken', 'interrupted'))
        ),
        PRIMARY KEY (session_id, sequence),
        FOREIGN KEY (session_id, retained) REFERENCES practice_sessions(id, save_transcript) ON DELETE CASCADE
      );
      INSERT INTO practice_turns_v14 SELECT session_id, retained, sequence, role, text, delivery FROM practice_turns;
      DROP TABLE practice_turns;
      ALTER TABLE practice_turns_v14 RENAME TO practice_turns;
    `);
  if (!settingsColumns.some((column) => column.name === 'firecrawl_enabled'))
    db.execSync(
      'ALTER TABLE settings ADD COLUMN firecrawl_enabled INTEGER NOT NULL DEFAULT 0 CHECK (firecrawl_enabled IN (0, 1));',
    );
  const agentColumns = db.getAllSync<{ name: string }>('PRAGMA table_info(agents)');
  if (!agentColumns.some((column) => column.name === 'attachments'))
    db.execSync(`
      ALTER TABLE agents ADD COLUMN attachments TEXT NOT NULL DEFAULT '[]'
        CHECK (json_valid(attachments) AND json_type(attachments) = 'array');
    `);
  db.execSync(`
    CREATE TABLE IF NOT EXISTS paths (
      id TEXT PRIMARY KEY NOT NULL,
      revision INTEGER NOT NULL CHECK (revision > 0),
      record TEXT NOT NULL CHECK (json_valid(record)
        AND json_extract(record, '$.id') = id
        AND json_extract(record, '$.revision') = revision)
    );
    PRAGMA user_version = 17;
  `);
}
