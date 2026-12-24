/// <reference types="node" />

import { mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { compileAgentPrompt } from '@/domain/agent-prompt';
import { agentContextNotes, agentMemory, agentPreferences, nextFocus } from '@/domain/continuity';
import type { Agent, Intention, Result, SessionId } from '@/domain/contracts';
import { revisitDue } from '@/domain/revisit';
import { nextPathModule, pathProgress, pathVersion } from '@/domain/paths';
import { fourierPath } from '@/fixtures/paths';
import type { LocalDatabase } from '@/services/storage/database';
import {
  createConnectionMetadata,
  createFirecrawlPermission,
} from '@/services/storage/endpoint-metadata';
import { openLocalLibrary } from '@/services/storage/library';
import { resumeLocalReset } from '@/services/storage/reset';
import { practiceInstructions } from '@/services/practice/context';
import { inferenceActivityLimit, type InferenceActivity } from '@/services/inference/activity';
import { reserveForeground } from '@/services/foreground';
import { makePreviewBrief } from '@/fixtures/goals';

function sqlite(path = ':memory:') {
  const db = new DatabaseSync(path);
  const adapter: LocalDatabase = {
    execSync: (sql: string) => db.exec(sql),
    getFirstSync: <T>(sql: string, ...params: SQLInputValue[]) =>
      (db.prepare(sql).get(...params) as T | undefined) ?? null,
    getAllSync: <T>(sql: string, ...params: SQLInputValue[]) =>
      db.prepare(sql).all(...params) as T[],
    runSync: (sql: string, ...params: SQLInputValue[]) => db.prepare(sql).run(...params),
    withTransactionSync(operation: () => void) {
      db.exec('BEGIN IMMEDIATE');
      try {
        operation();
        db.exec('COMMIT');
      } catch (error) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // SQLite can roll back the transaction itself when the database is full.
        }
        throw error;
      }
    },
  };
  return { db, adapter };
}

const details = { area: 'Local geology', intention: 'refresh', approach: 'Use examples.' } as const;
const connection = {
  destination: 'https://fixture.invalid/v1/chat/completions',
  modelId: 'fixture',
};
const dropRevisionMetadata = `
  ALTER TABLE settings DROP COLUMN firecrawl_enabled;
  DROP TABLE draft_transcripts;
  DROP TABLE endpoint_config;
  ALTER TABLE brief_revisions DROP COLUMN renderer_version;
  ALTER TABLE brief_revisions DROP COLUMN drafting_model;
  ALTER TABLE brief_revisions DROP COLUMN config_hash;
  ALTER TABLE brief_revisions DROP COLUMN created_at;
`;

describe('SQLite library', () => {
  it('resumes a first goal without a transcript and publishes the edited focus after reopening', () => {
    const { db, adapter } = sqlite();
    try {
      const store = openLocalLibrary(adapter);
      expect(store.getSnapshot().onboardingComplete).toBe(false);
      expect(store.completeOnboarding().ok).toBe(true);
      const focus = 'Describe the rock layers in a local cliff.';
      const saved = store.saveGoal('Explain local geology.', 'Look up the trail.', undefined, {
        ...details,
        focus,
        edits: ['first_conversation.focus'],
      });
      if (!saved.ok) throw new Error(saved.error.message);
      const resumed = openLocalLibrary(adapter);
      expect(resumed.getSnapshot()).toMatchObject({
        onboardingComplete: true,
        transcriptDefault: false,
        agents: [],
        drafts: [saved.value],
      });
      expect(resumed.getSnapshot().drafts[0]?.transcript).toBeUndefined();
      const created = resumed.publishDraft(saved.value.id, saved.value.revision);
      if (!created.ok) throw new Error(created.error.message);
      const library = openLocalLibrary(adapter).getSnapshot();
      expect(library.drafts).toEqual([]);
      expect(library.agents[0]?.notes).toBe('Look up the trail.');
      expect(nextFocus(library.agents[0]!, library.sessions).focus).toBe(focus);
    } finally {
      db.close();
    }
  });

  it('upgrades v15 with endpoint metadata intact and publishes a path atomically', () => {
    const { db, adapter } = sqlite();
    const value = <T>(result: Result<T>) => {
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    };
    try {
      let store = openLocalLibrary(adapter);
      const previous = value(
        store.saveGoal('Discuss local geology.', 'Keep this note.', undefined, details),
      );
      const standalone = value(store.publishDraft(previous.id, previous.revision));
      const endpoints = createConnectionMetadata(adapter);
      endpoints.write({
        settings: {
          baseUrl: 'https://fixture.invalid/v1',
          modelId: 'fixture',
          streaming: true,
          legacyTokenLimit: false,
        },
        tested: true,
        textSharingAllowed: true,
        revision: 1,
        credentialRef: 'a',
      });
      const endpointBefore = endpoints.read();
      db.exec('DROP TABLE paths; PRAGMA user_version = 15;');
      store = openLocalLibrary(adapter);
      expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 17 });
      expect(store.getSnapshot().agents).toEqual([standalone]);
      expect(endpoints.read()).toEqual(endpointBefore);

      const plan = {
        ...fourierPath,
        modules: [{ ...fourierPath.modules[0]!, skipped: true }, ...fourierPath.modules.slice(1)],
      };
      const attachments = [
        { name: 'Fourier notes.txt', text: 'Read after the first talk.', excerpt: false },
      ];
      const draft = value(
        store.saveGoal(plan.objective, 'Goal notes', undefined, {
          ...details,
          pathReview: plan,
          attachments,
        }),
      );
      db.exec(
        "CREATE TRIGGER reject_path BEFORE INSERT ON paths BEGIN SELECT RAISE(ABORT, 'test rollback'); END;",
      );
      expect(store.publishPath(draft.id, draft.revision)).toMatchObject({ ok: false });
      db.exec('DROP TRIGGER reject_path;');
      store = openLocalLibrary(adapter);
      expect(store.getSnapshot().agents).toEqual([standalone]);
      expect(store.getSnapshot().drafts).toEqual([draft]);

      const path = value(store.publishPath(draft.id, draft.revision));
      store = openLocalLibrary(adapter);
      expect(value(store.publishPath(draft.id, draft.revision))).toEqual(path);
      const agents = store.getSnapshot().agents;
      expect(agents).toHaveLength(7);
      expect(agents[1]).toMatchObject({ notes: 'Goal notes', attachments });
      expect(agents[2]).toMatchObject({ notes: '' });
      expect(agents[2]?.attachments).toBeUndefined();
      expect(pathProgress(path)).toBe('1 of 6 done');
      expect(nextPathModule(path, agents)?.agent.brief.name).toBe('Integrals of sine and cosine');

      const next = value(store.setPathModuleStatus(path.id, path.revision, agents[2]!.id, 'done'));
      expect(store.applyPathChanges(pathVersion(path, agents), [])).toMatchObject({
        ok: false,
        error: { code: 'revision_conflict' },
      });
      const reworded = value(
        store.applyPathChanges(pathVersion(next, agents), [
          { kind: 'reword', agentId: agents[6]!.id, objective: 'Hear a song as frequencies' },
          { kind: 'add', module: { ...fourierPath.modules[5]!, name: 'Audio EQ' } },
        ]),
      );
      store = openLocalLibrary(adapter);
      expect(store.getSnapshot().paths).toEqual([reworded]);
      expect(store.getSnapshot().agents[6]).toMatchObject({
        id: agents[6]!.id,
        revision: 2,
        brief: { primary_objective: 'Hear a song as frequencies' },
      });
      value(store.deleteAgent(agents[1]!.id));
      store = openLocalLibrary(adapter);
      expect(store.getSnapshot().paths[0]?.modules).toHaveLength(6);
      expect(store.getSnapshot().agents[0]).toEqual(standalone);
    } finally {
      db.close();
    }
  });

  it('adds a path to a saved agent and preserves its history, brief and attachments', () => {
    const { db, adapter } = sqlite();
    const value = <T>(result: Result<T>) => {
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    };
    try {
      const store = openLocalLibrary(adapter);
      const draft = value(
        store.saveGoal('Discuss erosion.', 'Keep this note.', undefined, {
          ...details,
          attachments: [{ name: 'Shorelines.txt', text: 'Original reference', excerpt: false }],
        }),
      );
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const session = value(
        store.beginSession({
          agent,
          connection,
          intention: 'build',
          focus: 'Shorelines',
          minutes: 5,
          situation: '',
        }),
      );
      value(
        store.recordPracticeTurn(session, {
          sequence: 1,
          role: 'user',
          text: 'How do cliffs erode?',
          delivery: 'final',
        }),
      );
      value(store.endSession(session));
      const before = store.getSnapshot();
      const modules = [{ ...fourierPath.modules[0]!, skipped: true }, fourierPath.modules[1]!];
      const otherView = openLocalLibrary(adapter);
      const path = value(store.createPathFromAgent(agent, modules, 'fixture/model'));
      expect(path.modules[0]).toMatchObject({ agentId: agent.id, status: 'pending' });
      expect(path.modules[1]?.status).toBe('skipped');
      expect(store.createPathFromAgent(agent, modules)).toMatchObject({ ok: false });
      expect(otherView.createPathFromAgent(agent, modules)).toMatchObject({ ok: false });
      const reopened = openLocalLibrary(adapter).getSnapshot();
      expect(reopened.paths).toEqual([path]);
      expect(reopened.agents[0]).toEqual(before.agents[0]);
      expect(reopened.agents).toHaveLength(3);
      expect(reopened.sessions).toEqual(before.sessions);
      expect(reopened.agents[1]?.attachments).toBeUndefined();
    } finally {
      db.close();
    }
  });

  it('carries only earlier module recap points and stops practice when their source is removed', () => {
    const { db, adapter } = sqlite();
    const value = <T>(result: Result<T>) => {
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    };
    try {
      const store = openLocalLibrary(adapter);
      const plan = { ...fourierPath, modules: fourierPath.modules.slice(0, 3) };
      const draft = value(
        store.saveGoal(plan.objective, '', undefined, { ...details, pathReview: plan }),
      );
      value(store.publishPath(draft.id, draft.revision));
      const [first, second, third] = store.getSnapshot().agents;
      const begin = (agent: Agent) =>
        value(
          store.beginSession({
            agent,
            connection,
            intention: 'build',
            focus: agent.brief.first_conversation.focus,
            minutes: 5,
            situation: '',
            saveTranscript: false,
          }),
        );
      function record(agent: Agent, concept: string) {
        const id = begin(agent);
        value(
          store.recordPracticeTurn(id, {
            sequence: 1,
            role: 'user',
            text: 'Raw practice text',
            delivery: 'final',
          }),
        );
        value(store.rememberContext(id, 1, 'A private note for this module'));
        value(store.endSession(id));
        value(store.updateRecap(id, 1, 'pending'));
        value(
          store.updateRecap(id, 1, 'ready', {
            covered: [concept],
            takeaways: [],
            revisit_questions: ['What still cancels?'],
            next_conversation: 'Work through another example.',
            coverage: 'complete',
            evidence_mode: 'validated_ephemeral',
          }),
        );
        return id;
      }
      record(third!, 'A later module’s point');
      const earlier = record(first!, 'Signed areas can cancel');
      const current = begin(second!);
      const session = store.getSnapshot().activeSession!;
      expect(session.path_memory_sources).toEqual([{ session_id: earlier, recap_version: 1 }]);
      const prompt = value(practiceInstructions(session, value(store.practiceContext(current))));
      expect(prompt.reference).toContain('Signed areas can cancel');
      expect(prompt.reference).toContain('What still cancels?');
      expect(prompt.reference).not.toContain('A later module’s point');
      expect(prompt.reference).not.toContain('A private note');
      expect(prompt.reference).not.toContain('Raw practice text');
      expect(value(store.deleteSession(earlier)).stopped).toBe(current);
      const fresh = begin(second!);
      expect(value(store.practiceContext(fresh)).path?.memory).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('upgrades version 13 transcripts without losing turns and retains longer spoken replies', () => {
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      let store = openLocalLibrary(adapter);
      const draft = value(store.saveGoal('Discuss rock layers.', '', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const begin = () =>
        value(
          store.beginSession({
            agent,
            connection,
            intention: 'build',
            focus: 'Rock layers',
            minutes: 5,
            situation: '',
            saveTranscript: true,
          }),
        );
      const previous = begin();
      const previousTurn = {
        sequence: 1,
        role: 'user',
        text: 'Explain those layers.',
        delivery: 'final',
      } as const;
      value(store.recordPracticeTurn(previous, previousTurn));
      value(store.endSession(previous));
      const agentsBeforeMigration = store.getSnapshot().agents;
      // Restore the actual v13 table constraint before exercising the upgrade.
      db.exec(`
        CREATE TABLE practice_turns_v13 (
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
        INSERT INTO practice_turns_v13 SELECT * FROM practice_turns;
        DROP TABLE practice_turns;
        ALTER TABLE practice_turns_v13 RENAME TO practice_turns;
        PRAGMA user_version = 13;
      `);
      store = openLocalLibrary(adapter);
      expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 17 });
      expect(value(store.retainedPracticeTurns(previous))).toEqual([previousTurn]);
      expect(store.getSnapshot().agents).toEqual(agentsBeforeMigration);
      const session = begin();
      const turn = {
        sequence: 1,
        role: 'assistant',
        text: 'An explanation of the rock layers and how they formed. '.repeat(100).trim(),
        delivery: 'spoken',
      } as const;
      value(store.recordPracticeTurn(session, turn));
      value(store.endSession(session));
      const reopened = openLocalLibrary(adapter);
      expect(value(reopened.retainedPracticeTurns(session))).toEqual([turn]);
    } finally {
      db.close();
    }
  });

  it('leaves Firecrawl off when upgrading a v12 library and clears consent on reset', () => {
    const { db, adapter } = sqlite();
    try {
      openLocalLibrary(adapter);
      db.exec('ALTER TABLE settings DROP COLUMN firecrawl_enabled; PRAGMA user_version = 12;');
      const store = openLocalLibrary(adapter);
      const permission = createFirecrawlPermission(adapter);
      expect(permission.read()).toBe(false);
      permission.write(true);
      expect(permission.read()).toBe(true);
      expect(store.reset().ok).toBe(true);
      expect(permission.read()).toBe(false);
      expect(() => permission.write(true)).toThrow('Local reset is pending.');
      expect(store.finishReset().ok).toBe(true);
      expect(permission.read()).toBe(false);
    } finally {
      db.close();
    }
  });

  it('upgrades a version 12 library without losing agents, notes, settings or endpoint metadata', () => {
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const first = openLocalLibrary(adapter);
      const draft = value(
        first.saveGoal('Discuss local geology.', 'Original notes.', undefined, details),
      );
      const agent = value(first.publishDraft(draft.id, draft.revision));
      value(first.setTranscriptDefault(true));
      const metadata = createConnectionMetadata(adapter);
      const record = {
        settings: {
          baseUrl: 'https://fixture.invalid/v1',
          modelId: 'fixture',
          streaming: true,
          legacyTokenLimit: false,
        },
        tested: true,
        textSharingAllowed: true,
        revision: 1,
        credentialRef: 'a' as const,
      };
      metadata.write(record);
      db.exec('ALTER TABLE settings DROP COLUMN onboarding_complete; PRAGMA user_version = 12;');
      let reopened = openLocalLibrary(adapter);
      expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 17 });
      expect(reopened.getSnapshot().agents).toEqual([agent]);
      expect(reopened.getSnapshot().transcriptDefault).toBe(true);
      expect(createConnectionMetadata(adapter).read()).toEqual(record);
      expect(reopened.getSnapshot().onboardingComplete).toBe(false);
      value(reopened.completeOnboarding());
      reopened = openLocalLibrary(adapter);
      expect(reopened.getSnapshot().onboardingComplete).toBe(true);
      expect(reopened.getSnapshot().agents[0]?.notes).toBe('Original notes.');
    } finally {
      db.close();
    }
  });
  it('forgets one recap item durably, keeps its history and ends practice using that source', () => {
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      let store = openLocalLibrary(adapter);
      const draft = value(store.saveGoal('Discuss rock layers.', '', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const begin = () =>
        value(
          store.beginSession({
            agent,
            connection,
            intention: 'refresh',
            focus: 'Rock layers',
            minutes: 5,
            situation: '',
            saveTranscript: true,
          }),
        );
      const source = begin();
      value(
        store.recordPracticeTurn(source, {
          sequence: 1,
          role: 'user',
          text: 'Layers tell us about time.',
          delivery: 'final',
        }),
      );
      value(store.endSession(source));
      value(store.updateRecap(source, 1, 'pending'));
      value(
        store.updateRecap(source, 1, 'ready', {
          covered: ['Relative ages', 'Volcanic deposits'],
          takeaways: ['Layers preserve a sequence.'],
          revisit_questions: ['How do faults change the order?'],
          next_conversation: 'Compare two layers.',
          coverage: 'complete',
          evidence_mode: 'retained_turns',
          source_turn_sequences: [1],
        }),
      );
      const dependent = begin();
      expect(value(store.practiceContext(dependent)).memory?.[0]?.concepts).toContain(
        'Relative ages',
      );
      expect(value(store.forgetRecapItem(agent.id, source, 'Relative ages'))).toBe(dependent);
      expect(store.getSnapshot().activeSession?.status).toBe('interrupted');
      store = openLocalLibrary(adapter);
      const saved = store.getSnapshot().sessions.find((item) => item.id === source)!;
      expect(saved.recap?.covered).toEqual(['Relative ages', 'Volcanic deposits']);
      expect(saved.forgotten_memory).toEqual(['Relative ages']);
      const memory = agentMemory(agent, store.getSnapshot().sessions);
      expect(memory[0]?.concepts).toEqual(['Volcanic deposits']);
      expect(memory[0]?.questions).toEqual(['How do faults change the order?']);
      const next = begin();
      expect(value(store.practiceContext(next)).memory?.[0]?.concepts).toEqual([
        'Volcanic deposits',
      ]);
      expect(store.forgetRecapItem(agent.id, source, 'Invented item').ok).toBe(false);
      const unfinished = value(
        store.saveGoal('A separate goal.', '', undefined, details, undefined, {
          saveTranscript: true,
          message: { kind: 'goal', text: 'A separate goal.' },
        }),
      );
      expect(
        store.getSnapshot().drafts.find((item) => item.id === unfinished.id)?.transcript,
      ).toHaveLength(1);
      expect(value(store.deleteSavedTranscripts()).stopped).toBe(next);
      store = openLocalLibrary(adapter);
      expect(value(store.retainedPracticeTurns(source))).toEqual([]);
      expect(store.getSnapshot().sessions.find((item) => item.id === source)?.recap).not.toBeNull();
      expect(
        store.getSnapshot().drafts.find((item) => item.id === unfinished.id)?.transcript,
      ).toBeUndefined();
      value(store.deleteUnfinishedDrafts());
      store = openLocalLibrary(adapter);
      expect(store.getSnapshot().drafts).toEqual([]);
      expect(store.getSnapshot().agents).toHaveLength(1);
      expect(store.getSnapshot().sessions.length).toBeGreaterThan(0);
    } finally {
      db.close();
    }
  });
  it('rolls back an upgrade when a restored record fails validation and can retry after repair', () => {
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const store = openLocalLibrary(adapter);
      const draft = value(
        store.saveGoal('Discuss lava flows.', 'Original notes.', undefined, details),
      );
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const session = value(
        store.beginSession({
          agent,
          connection,
          intention: 'build',
          focus: 'Lava flows',
          minutes: 5,
          situation: '',
          saveTranscript: true,
        }),
      );
      value(
        store.recordPracticeTurn(session, {
          role: 'user',
          sequence: 1,
          delivery: 'final',
          text: 'Lava can cool into rock.',
        }),
      );
      const review = value(store.saveGoal('Review another example.', '', undefined, details));
      db.exec(`DROP TABLE draft_transcripts;
        ALTER TABLE settings DROP COLUMN firecrawl_enabled;
        DROP INDEX practice_sessions_started;
        DROP INDEX practice_sessions_agent_started;
        CREATE INDEX practice_sessions_agent_started ON practice_sessions(agent_id, started_at DESC);
        PRAGMA user_version = 10;`);
      const update = db.prepare('UPDATE drafts SET details = ? WHERE id = ?');
      update.run('{}', review.id);
      expect(() => openLocalLibrary(adapter)).toThrow();
      expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 10 });
      expect(
        db.prepare("SELECT name FROM sqlite_master WHERE name = 'practice_sessions_started'").get(),
      ).toBeUndefined();
      expect(db.prepare('SELECT status FROM practice_sessions WHERE id = ?').get(session)).toEqual({
        status: 'active',
      });

      update.run(JSON.stringify(review.details), review.id);
      const restored = openLocalLibrary(adapter);
      expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 17 });
      expect(restored.getSnapshot().agents).toEqual([agent]);
      expect(restored.getSnapshot().drafts).toEqual([review]);
      expect(restored.getSnapshot().sessions[0]?.status).toBe('interrupted');
      expect(value(restored.retainedPracticeTurns(session))).toMatchObject([
        { text: 'Lava can cool into rock.' },
      ]);
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('keeps submitted setup dialogue only for opted-in drafts and purges it with the draft', () => {
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const store = openLocalLibrary(adapter);
      const goal = 'Discuss lava flows with friends.';
      const question = { kind: 'question', text: 'What would you like to explain?' } as const;
      const answer = { kind: 'answer', text: 'A fixture answer outside the brief.' } as const;
      const off = value(store.saveGoal(goal, '', undefined, details));
      const optedIn = value(
        store.saveGoal(goal, '', undefined, details, undefined, {
          saveTranscript: true,
          message: { kind: 'goal', text: goal },
          reserveReply: true,
        }),
      );
      expect(
        value(
          store.saveGoal(goal, '', off.id, details, off.revision, {
            saveTranscript: true,
            message: answer,
          }),
        ).transcript,
      ).toBeUndefined();
      const asked = value(
        store.saveGoal(goal, '', optedIn.id, details, optedIn.revision, { message: question }),
      );
      const answered = value(
        store.saveGoal(goal, '', asked.id, details, asked.revision, { message: answer }),
      );
      const retried = value(
        store.saveGoal(goal, '', answered.id, details, answered.revision, {
          saveTranscript: false,
          message: answer,
        }),
      );
      expect(
        store.saveGoal(goal, '', answered.id, details, answered.revision, { message: question }),
      ).toMatchObject({ ok: false, error: { code: 'revision_conflict' } });
      expect(retried.transcript).toEqual([{ kind: 'goal', text: goal }, question, answer]);
      expect(db.prepare('SELECT draft_id FROM draft_transcripts').all()).toEqual([
        { draft_id: optedIn.id },
      ]);
      const restored = openLocalLibrary(adapter);
      expect(restored.getSnapshot().drafts.find(({ id }) => id === retried.id)).toEqual(retried);
      const agent = value(restored.publishDraft(retried.id, retried.revision));
      expect(
        JSON.stringify(value(restored.briefConfiguration(agent.id, agent.revision))),
      ).not.toContain(answer.text);
      expect(db.prepare('SELECT * FROM draft_transcripts').all()).toEqual([]);

      const savedDraft = () =>
        value(
          restored.saveGoal(goal, '', undefined, details, undefined, {
            saveTranscript: true,
            message: answer,
          }),
        );
      const discarded = savedDraft();
      value(restored.discardDraft(discarded.id, discarded.revision));
      expect(db.prepare('SELECT * FROM draft_transcripts').all()).toEqual([]);
      const expired = savedDraft();
      db.prepare('UPDATE drafts SET updated_at = ? WHERE id = ?').run(
        '2000-01-01T00:00:00.000Z',
        expired.id,
      );
      const reopened = openLocalLibrary(adapter);
      expect(reopened.getSnapshot().drafts.some(({ id }) => id === expired.id)).toBe(false);
      expect(db.prepare('SELECT * FROM draft_transcripts').all()).toEqual([]);
      value(
        reopened.saveGoal(goal, '', undefined, details, undefined, {
          saveTranscript: true,
          message: answer,
        }),
      );
      value(reopened.reset());
      expect(db.prepare('SELECT * FROM draft_transcripts').all()).toEqual([]);
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('keeps the previous draft and permits retry when SQLite cannot allocate another page', () => {
    const { db, adapter } = sqlite();
    try {
      db.exec('PRAGMA page_size = 1024;');
      const store = openLocalLibrary(adapter);
      const first = store.saveGoal('Discuss lava flows.', 'Original notes.', undefined, details);
      if (!first.ok) throw new Error(first.error.message);
      const before = store.getSnapshot();
      const pages = db.prepare('PRAGMA page_count').get()?.page_count;
      if (typeof pages !== 'number') throw new Error('Expected SQLite page count');
      db.exec(`PRAGMA max_page_count = ${pages};`);
      const replace = () =>
        store.saveGoal(
          first.value.opening_goal,
          'A'.repeat(20_000),
          first.value.id,
          first.value.details,
          first.value.revision,
        );
      expect(replace()).toMatchObject({ ok: false, error: { code: 'storage_unavailable' } });
      expect(store.getSnapshot()).toBe(before);
      expect(db.prepare('SELECT revision, notes FROM drafts').get()).toEqual({
        revision: 1,
        notes: 'Original notes.',
      });
      db.exec(`PRAGMA max_page_count = ${pages + 50};`);
      expect(replace()).toMatchObject({ ok: true, value: { id: first.value.id, revision: 2 } });
    } finally {
      db.close();
    }
  });

  it('keeps the first end boundary when saving a stopped session must be retried', () => {
    const { db, adapter } = sqlite();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-08T12:00:00Z'));
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const store = openLocalLibrary(adapter);
      const draft = value(store.saveGoal('Discuss lava flows.', '', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const id = value(
        store.beginSession({
          agent,
          connection,
          intention: 'build',
          focus: 'Lava flows',
          minutes: 5,
          situation: '',
          saveTranscript: true,
        }),
      );
      db.exec(`CREATE TRIGGER reject_session_end BEFORE UPDATE OF status ON practice_sessions
        WHEN NEW.status = 'completed' BEGIN SELECT RAISE(ABORT, 'fixture write failure'); END`);
      vi.setSystemTime(new Date('2026-11-08T12:00:05Z'));
      expect(store.endSession(id, true)).toMatchObject({
        ok: false,
        error: { code: 'storage_unavailable' },
      });
      vi.setSystemTime(new Date('2026-11-08T12:00:55Z'));
      value(store.pauseSession(id, true));
      expect(store.getSnapshot().activeSession?.status).toBe('active');
      expect(
        store.recordPracticeTurn(id, {
          role: 'user',
          delivery: 'final',
          sequence: 1,
          text: 'Late capture.',
        }).ok,
      ).toBe(false);
      expect(store.getSnapshot().sessions).toEqual([]);
      db.exec('DROP TRIGGER reject_session_end');
      value(store.endSession(id, true));
      expect(store.getSnapshot().sessions[0]).toMatchObject({
        id,
        status: 'completed',
        source_partial: true,
        active_seconds: 5,
        ended_at: '2026-11-08T12:00:05.000Z',
      });
      expect(value(store.retainedPracticeTurns(id))).toEqual([]);
    } finally {
      vi.useRealTimers();
      db.close();
    }
  });

  it('starts and resumes practice only with an available foreground and current accepted agent', () => {
    const { db, adapter } = sqlite();
    let release: (() => void) | null = null;
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const store = openLocalLibrary(adapter);
      const draft = value(store.saveGoal('Discuss rock layers.', '', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const start = (selected = agent, endpoint: typeof connection | null = connection) =>
        store.beginSession({
          agent: selected,
          ...(endpoint ? { connection: endpoint } : {}),
          intention: 'refresh',
          focus: 'Rock layers',
          minutes: 5,
          situation: '',
        });
      release = reserveForeground();
      if (!release) throw new Error('Expected an available reservation');
      expect(start()).toMatchObject({ ok: false, error: { code: 'interaction_busy' } });
      expect(store.getSnapshot().activeSession).toBeNull();
      release();
      const id = value(start());
      value(store.pauseSession(id, true));
      release = reserveForeground();
      if (!release) throw new Error('Expected an available reservation');
      expect(store.resumePractice(id)).toMatchObject({
        ok: false,
        error: { code: 'interaction_busy' },
      });
      expect(store.getSnapshot().activeSession).toMatchObject({ id, status: 'paused' });
      release();
      value(store.resumePractice(id));
      expect(store.getSnapshot().activeSession).toMatchObject({ id, status: 'active' });
      expect(start()).toMatchObject({ ok: false, error: { code: 'interaction_busy' } });
      value(store.interruptSession(id));
      const edit = value(
        store.saveAgentEdit(
          agent.id,
          agent.revision,
          { ...agent.brief, name: 'Erosion guide' },
          null,
        ),
      );
      const revised = value(store.publishAgentEdit(agent.id, edit, 'update'));
      expect(start()).toMatchObject({ ok: false, error: { code: 'revision_conflict' } });
      expect(start(revised, null)).toMatchObject({
        ok: false,
        error: { code: 'credential_unavailable' },
      });
      value(store.setAgentArchived(revised.id, true));
      expect(start(revised)).toMatchObject({ ok: false, error: { code: 'revision_conflict' } });
      value(store.deleteAgent(revised.id));
      expect(start(revised)).toMatchObject({ ok: false, error: { code: 'revision_conflict' } });
    } finally {
      release?.();
      db.close();
    }
  });

  it('keeps referenced brief and notes revisions and prunes them when the last reference is removed', () => {
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      let store = openLocalLibrary(adapter);
      const draft = value(
        store.saveGoal('Discuss rock layers.', 'Original notes.', undefined, details),
      );
      const first = value(store.publishDraft(draft.id, draft.revision));
      const session = value(
        store.beginSession({
          agent: first,
          connection,
          intention: 'refresh',
          focus: 'Rock layers',
          minutes: 5,
          situation: '',
          useNotes: true,
        }),
      );
      value(store.endSession(session));
      function rename(agent: Agent, name: string) {
        const edit = value(
          store.saveAgentEdit(agent.id, agent.revision, { ...agent.brief, name }, null),
        );
        return value(store.publishAgentEdit(agent.id, edit, 'update'));
      }
      const second = rename(first, 'Intermediate name');
      value(store.saveNotes(first.id, 'Intermediate notes.'));
      const third = rename(second, 'Current name');
      value(store.saveNotes(first.id, 'Current notes.'));
      const revisions = (table: 'brief_revisions' | 'notes_revisions') =>
        db
          .prepare(`SELECT revision FROM ${table} WHERE agent_id = ? ORDER BY revision`)
          .all(first.id)
          .map((row) => row.revision);
      expect(revisions('brief_revisions')).toEqual([1, 3]);
      expect(revisions('notes_revisions')).toEqual([1, 3]);
      expect(Object.keys(store.getSnapshot().briefRevisions)).toEqual([
        `${first.id}:1`,
        `${first.id}:3`,
      ]);

      // Recreate legacy records that had no cleanup at the time they were saved.
      db.prepare(`INSERT INTO notes_revisions VALUES (?, 90, 'Legacy unreferenced notes')`).run(
        first.id,
      );
      db.prepare(
        `INSERT INTO brief_revisions
        SELECT agent_id, 90, brief, compiled_prompt, template_version, field_origins,
          renderer_version, drafting_model, config_hash, created_at
        FROM brief_revisions WHERE agent_id = ? AND revision = 3`,
      ).run(first.id);
      const edit = value(
        store.saveAgentEdit(
          third.id,
          third.revision,
          { ...third.brief, name: 'Saved draft' },
          null,
        ),
      );
      db.prepare(
        `UPDATE agent_edit_drafts SET base_revision = 90,
        record = json_set(record, '$.baseRevision', 90) WHERE agent_id = ?`,
      ).run(first.id);

      store = openLocalLibrary(adapter);
      expect(revisions('brief_revisions')).toEqual([1, 3, 90]);
      expect(revisions('notes_revisions')).toEqual([1, 3]);
      const historical = store.getSnapshot().sessions.find(({ id }) => id === session)!;
      expect(store.briefForSession(historical)).toEqual(first.brief);
      expect(value(store.practiceContext(session))).toMatchObject({
        compiledPrompt: compileAgentPrompt(first.brief),
        notes: 'Original notes.',
      });
      value(store.discardAgentEdit(first.id, edit));
      expect(revisions('brief_revisions')).toEqual([1, 3]);
      value(store.deleteSession(session));
      expect(revisions('brief_revisions')).toEqual([3]);
      expect(revisions('notes_revisions')).toEqual([3]);
      expect(store.briefForSession(historical)).toBeNull();
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('rolls back both interrupted practice and recap recovery when startup cleanup fails', () => {
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const store = openLocalLibrary(adapter);
      const draft = value(store.saveGoal('Discuss rock layers.', '', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const start = () =>
        value(
          store.beginSession({
            agent,
            connection,
            intention: 'refresh',
            focus: 'Rock layers',
            minutes: 5,
            situation: '',
            saveTranscript: false,
          }),
        );
      const pending = start();
      value(
        store.recordPracticeTurn(pending, {
          role: 'user',
          delivery: 'final',
          sequence: 1,
          text: 'Erosion changes rock layers.',
        }),
      );
      value(store.endSession(pending));
      value(store.updateRecap(pending, 1, 'pending'));
      const active = start();
      db.exec(`CREATE TRIGGER reject_recovery BEFORE UPDATE OF record ON practice_sessions
        WHEN json_extract(OLD.record, '$.recap_status') = 'pending'
        BEGIN SELECT RAISE(ABORT, 'fixture recovery failure'); END`);
      expect(() => openLocalLibrary(adapter)).toThrow('fixture recovery failure');
      const read = db.prepare(
        `SELECT status, json_extract(record, '$.recap_status') AS recap FROM practice_sessions WHERE id = ?`,
      );
      expect(read.get(active)).toMatchObject({ status: 'active' });
      expect(read.get(pending)).toMatchObject({ recap: 'pending' });
      db.exec('DROP TRIGGER reject_recovery');
      const recovered = openLocalLibrary(adapter);
      expect(value(recovered.practiceHistory({})).sessions).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: active, status: 'interrupted' }),
          expect.objectContaining({ id: pending, recap_status: 'unavailable_source_lost' }),
        ]),
      );
    } finally {
      db.close();
    }
  });

  it('expires inactive creation and edit drafts while the library stays open', () => {
    const { db, adapter } = sqlite();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-01T12:00:00Z'));
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const store = openLocalLibrary(adapter);
      const seed = value(store.saveGoal('Explain erosion.', '', undefined, details));
      const agent = value(store.publishDraft(seed.id, seed.revision));
      const candidate = { ...agent.brief, name: 'Draft name' };
      const edit = value(store.saveAgentEdit(agent.id, agent.revision, candidate, null));
      const expired = value(store.saveGoal('Old setup', 'Old draft note.'));

      vi.setSystemTime(new Date('2026-10-31T12:00:00Z'));
      const recent = value(store.saveGoal('Recent setup'));
      value(store.expireDrafts());
      expect(store.getSnapshot().drafts.map(({ id }) => id)).toContain(expired.id);
      vi.setSystemTime(new Date('2026-10-31T12:00:00.001Z'));
      value(store.expireDrafts());
      expect(store.getSnapshot().drafts.map(({ id }) => id)).toEqual([recent.id]);
      expect(store.getSnapshot().agentEdits[agent.id]).toBeUndefined();
      expect(
        store.saveGoal('Late setup suggestion', '', expired.id, undefined, expired.revision),
      ).toMatchObject({
        ok: false,
        error: { code: 'revision_conflict' },
      });
      expect(store.saveAgentEdit(agent.id, agent.revision, candidate, edit)).toMatchObject({
        ok: false,
        error: { code: 'revision_conflict' },
      });
      expect(db.prepare('SELECT count(*) AS count FROM drafts').get()).toEqual({ count: 1 });
      expect(db.prepare('SELECT count(*) AS count FROM agent_edit_drafts').get()).toEqual({
        count: 0,
      });
      expect(store.getSnapshot().agents[0]?.brief).toEqual(agent.brief);
    } finally {
      vi.useRealTimers();
      db.close();
    }
  });

  it('pages terminal sessions by agent and intention across tied times, insertion, and deletion', () => {
    const { db, adapter } = sqlite();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-08T12:00:00Z'));
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      let store = openLocalLibrary(adapter);
      function publish(goal: string) {
        const draft = value(store.saveGoal(goal, '', undefined, details));
        return value(store.publishDraft(draft.id, draft.revision));
      }
      const first = publish('Discuss basalt.');
      const second = publish('Discuss granite.');
      function start(agent: Agent, intention: Intention) {
        return value(
          store.beginSession({
            agent,
            connection,
            intention,
            focus: 'Rock textures',
            minutes: 5,
            situation: '',
          }),
        );
      }
      const builds = Array.from({ length: 14 }, () => {
        const id = start(first, 'build');
        value(store.endSession(id));
        return id;
      }).reverse();
      const refresh = start(first, 'refresh');
      value(store.endSession(refresh));
      const other = start(second, 'build');
      value(store.interruptPractice());
      const active = start(first, 'build');

      const scoped = { agentId: first.id, intention: 'build' } as const;
      const page = value(store.practiceHistory(scoped));
      expect(page.sessions.map(({ id }) => id)).toEqual(builds.slice(0, 12));
      expect(
        value(store.practiceHistory({ agentId: first.id, intention: 'refresh' })).sessions,
      ).toMatchObject([{ id: refresh }]);
      expect(value(store.practiceHistory({ intention: 'build' })).sessions[0]).toMatchObject({
        id: other,
        status: 'interrupted',
      });
      if (!page.next) throw new Error('Expected a second page');

      value(store.endSession(active));
      value(store.deleteSession(builds[11]!));
      expect(value(store.practiceHistory({ ...scoped, after: page.next }))).toMatchObject({
        sessions: builds.slice(12).map((id) => ({ id })),
        next: null,
      });
      store = openLocalLibrary(adapter);
      expect(value(store.practiceHistory(scoped)).sessions[0]?.id).toBe(active);
      expect(
        value(store.practiceHistory({ agentId: second.id })).sessions.map(({ id }) => id),
      ).toEqual([other]);
    } finally {
      vi.useRealTimers();
      db.close();
    }
  });

  it('rejects stale notes saves and practice starts even when a second store holds the old revision', () => {
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const current = openLocalLibrary(adapter);
      const draft = value(
        current.saveGoal('Discuss lava flows.', 'Original notes.', undefined, details),
      );
      const original = value(current.publishDraft(draft.id, draft.revision));
      const stale = openLocalLibrary(adapter);
      value(current.saveNotes(original.id, 'Newer notes.', original.notes_revision));
      value(current.saveNotes(original.id, original.notes, original.notes_revision + 1));
      const latest = current.getSnapshot().agents[0]!;
      expect(latest).toMatchObject({ notes_revision: 3, notes: original.notes });

      const start = {
        agent: original,
        intention: 'build',
        focus: 'Rock formation',
        minutes: 5,
        situation: '',
        connection,
      } as const;
      for (const store of [current, stale]) {
        expect(
          store.saveNotes(original.id, 'Stale replacement.', original.notes_revision),
        ).toMatchObject({
          ok: false,
          error: { code: 'revision_conflict' },
        });
        expect(store.beginSession({ ...start, useNotes: true })).toMatchObject({
          ok: false,
          error: { code: 'revision_conflict' },
        });
        expect(store.getSnapshot().activeSession).toBeNull();
      }
      expect(db.prepare('SELECT count(*) AS count FROM practice_sessions').get()).toEqual({
        count: 0,
      });
      expect(db.prepare('SELECT revision, notes FROM notes_revisions').all()).toEqual([
        { revision: 3, notes: original.notes },
      ]);
      const withoutNotes = value(current.beginSession(start));
      expect(value(current.practiceContext(withoutNotes)).notes).toBe('');
      value(current.endSession(withoutNotes));
      const withNotes = value(current.beginSession({ ...start, agent: latest, useNotes: true }));
      expect(value(current.practiceContext(withNotes)).notes).toBe(latest.notes);
      expect(
        db.prepare('SELECT notes_revision FROM practice_sessions WHERE id = ?').get(withNotes),
      ).toEqual({ notes_revision: 3 });
    } finally {
      db.close();
    }
  });

  it('invalidates endpoint metadata as soon as a local reset is marked', () => {
    const { db, adapter } = sqlite();
    try {
      const store = openLocalLibrary(adapter);
      const endpoint = createConnectionMetadata(adapter);
      const record = {
        settings: {
          baseUrl: 'https://fixture.invalid/v1',
          modelId: 'fixture',
          streaming: true,
          legacyTokenLimit: false,
        },
        credentialRef: 'a',
        revision: 1,
        tested: true,
      } as const;
      endpoint.write(record);
      expect(endpoint.read()).toEqual(record);
      expect(store.reset().ok).toBe(true);
      expect(store.getSnapshot().resetPending).toBe(true);
      expect(endpoint.read()).toBeNull();
      expect(() => endpoint.write(record)).toThrow('Local reset is pending.');
      expect(store.finishReset().ok).toBe(true);
      endpoint.write(record);
      expect(endpoint.read()).toEqual(record);
    } finally {
      db.close();
    }
  });

  it('backfills hashes from the exact legacy prompts and fails closed on a mismatched fingerprint', () => {
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      let store = openLocalLibrary(adapter);
      const draft = value(store.saveGoal('Discuss erosion.', '', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      db.exec(`${dropRevisionMetadata} PRAGMA user_version = 8;`);
      const original =
        'An earlier template: preserve cafés and 🌊 in the exact saved instructions.';
      db.prepare(
        'UPDATE brief_revisions SET compiled_prompt = ?, template_version = 1 WHERE agent_id = ?',
      ).run(original, agent.id);
      store = openLocalLibrary(adapter);
      expect(value(store.briefConfiguration(agent.id, 1))).toMatchObject({
        revision: 1,
        compiledPrompt: original,
        templateVersion: 1,
        rendererVersion: 1,
        configHash: createHash('sha256').update(original, 'utf8').digest('hex'),
        draftingModel: null,
        createdAt: null,
      });
      const sessionId = value(
        store.beginSession({
          agent,
          connection,
          intention: 'refresh',
          focus: 'Shorelines',
          minutes: 5,
          situation: '',
        }),
      );
      expect(value(store.practiceContext(sessionId)).compiledPrompt).toBe(original);
      value(store.endSession(sessionId));
      db.prepare('UPDATE brief_revisions SET compiled_prompt = ? WHERE agent_id = ?').run(
        'Changed prompt',
        agent.id,
      );
      expect(store.briefConfiguration(agent.id, 1)).toMatchObject({
        ok: false,
        error: { code: 'source_lost' },
      });
      expect(store.practiceContext(sessionId).ok).toBe(false);
      expect(
        store.beginSession({
          agent,
          connection,
          intention: 'refresh',
          focus: 'Shorelines',
          minutes: 5,
          situation: '',
        }).ok,
      ).toBe(false);
    } finally {
      db.close();
    }
  });

  it('stores the configured drafting model and compact origins with the accepted revision', () => {
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const store = openLocalLibrary(adapter);
      const goal = 'Discuss shoreline retreat.';
      const candidate = makePreviewBrief({ ...details, goal });
      const draft = value(
        store.saveGoal(goal, '', undefined, {
          ...details,
          objective: goal,
          draftingModel: 'fixture/configured-model',
          guidance: {
            schema_version: 1,
            candidate,
            origins: [{ path: 'primary_objective', origin: 'stated' }],
            unresolved: [],
            next_question: null,
            goal_options: [],
          },
        }),
      );
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const accepted = value(openLocalLibrary(adapter).briefConfiguration(agent.id, 1));
      expect(accepted).toMatchObject({
        draftingModel: 'fixture/configured-model',
        fieldOrigins: { primary_objective: 'stated' },
        createdAt: expect.any(String),
      });
      expect(accepted.compiledPrompt).toBe(compileAgentPrompt(agent.brief));
      expect(accepted.configHash).toBe(
        createHash('sha256').update(accepted.compiledPrompt).digest('hex'),
      );
      expect(accepted.compiledPrompt).not.toContain('fixture/configured-model');
      expect(JSON.stringify(accepted.fieldOrigins)).not.toContain(goal);
    } finally {
      db.close();
    }
  });

  it('bounds local inference diagnostics and rejects late recordings after clear or reset', () => {
    const { db, adapter } = sqlite();
    try {
      const initial = openLocalLibrary(adapter);
      const draft = initial.saveGoal('Existing draft.');
      db.exec(`${dropRevisionMetadata} DROP TABLE inference_activity; PRAGMA user_version = 7;`);
      const store = openLocalLibrary(adapter);
      expect(store.getSnapshot().drafts[0]).toEqual(draft.ok && draft.value);
      const sample: InferenceActivity = {
        purpose: 'conversation',
        started_at: '2026-11-09T12:00:00.000Z',
        elapsed_ms: 1200,
        output_limit: 16384,
        outcome: 'completed',
        http_status: 200,
        transport: 'streaming',
      };
      for (let index = 0; index < inferenceActivityLimit + 5; index++)
        store.captureInferenceActivity()({ ...sample, input_tokens: index });
      const unvalidated = { ...sample, prompt: 'Content must never reach the library' };
      store.captureInferenceActivity()(unvalidated);
      const restored = openLocalLibrary(adapter).getSnapshot().inferenceActivity;
      expect(restored).toHaveLength(inferenceActivityLimit);
      expect(restored[0]?.input_tokens).toBe(inferenceActivityLimit + 4);
      expect(restored.at(-1)?.input_tokens).toBe(5);
      expect(restored[0]).not.toHaveProperty('output_tokens');
      expect(db.prepare('SELECT count(*) AS count FROM inference_activity').get()).toEqual({
        count: inferenceActivityLimit,
      });
      const inFlight = store.captureInferenceActivity();
      expect(store.clearInferenceActivity().ok).toBe(true);
      inFlight(sample);
      expect(openLocalLibrary(adapter).getSnapshot().inferenceActivity).toEqual([]);
      store.captureInferenceActivity()(sample);
      const pendingReset = store.captureInferenceActivity();
      expect(store.reset().ok).toBe(true);
      expect(store.finishReset().ok).toBe(true);
      pendingReset(sample);
      expect(openLocalLibrary(adapter).getSnapshot().inferenceActivity).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('expires old creation and edit drafts on open and preserves newer proposals', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-09-01T12:00:00Z'));
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const store = openLocalLibrary(adapter);
      const setup = value(store.saveGoal('Discuss rocks.', '', undefined, details));
      const agent = value(store.publishDraft(setup.id, setup.revision));
      const expired = value(store.saveGoal('Old topic.', '', undefined, details));
      const edit = value(
        store.saveAgentEdit(
          agent.id,
          agent.revision,
          {
            ...agent.brief,
            name: 'Old proposal',
          },
          null,
        ),
      );
      vi.setSystemTime(new Date('2026-10-02T12:00:00Z'));
      const recent = value(store.saveGoal('New topic.', '', undefined, details));
      const reopened = openLocalLibrary(adapter);
      expect(reopened.getSnapshot().drafts).toEqual([recent]);
      expect(reopened.getSnapshot().agentEdits).toEqual({});
      expect(reopened.publishDraft(expired.id, expired.revision).ok).toBe(false);
      expect(reopened.publishAgentEdit(agent.id, edit, 'update').ok).toBe(false);
      expect(reopened.getSnapshot().agents).toEqual([agent]);
    } finally {
      db.close();
      vi.useRealTimers();
    }
  });

  it('uses only explicitly saved future preferences and pins them to the next conversation', () => {
    const { db, adapter } = sqlite();
    try {
      let store = openLocalLibrary(adapter);
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const publish = (goal: string) => {
        const draft = value(store.saveGoal(goal, '', undefined, details));
        return value(store.publishDraft(draft.id, draft.revision));
      };
      const first = publish('Discuss basalt.');
      const second = publish('Discuss granite.');
      const begin = (agent: Agent) =>
        value(
          store.beginSession({
            agent,
            connection,
            intention: 'refresh',
            focus: 'Rock textures',
            minutes: 5,
            situation: '',
            saveTranscript: false,
          }),
        );
      function finish(agent: Agent) {
        const id = begin(agent);
        value(
          store.recordPracticeTurn(id, {
            sequence: 1,
            role: 'user',
            text: 'Only today, use very short answers.',
            delivery: 'final',
          }),
        );
        value(store.endSession(id));
        return id;
      }
      const firstSource = finish(first);
      const secondSource = finish(second);
      expect(agentPreferences(first, store.getSnapshot().sessions)).toEqual([]);
      const pref = value(store.rememberPreference(firstSource, 'Use simple analogies.'));
      expect(value(store.rememberPreference(firstSource, 'use simple analogies.')).id).toBe(
        pref.id,
      );
      const other = value(store.rememberPreference(secondSource, 'Ask for contrasting examples.'));
      expect(store.rememberPreference(firstSource, 'x'.repeat(201)).ok).toBe(false);
      store = openLocalLibrary(adapter);
      expect(agentPreferences(first, store.getSnapshot().sessions)).toMatchObject([
        { id: pref.id, source: firstSource, text: 'Use simple analogies.' },
      ]);
      const repeat = begin(first);
      const active = store.getSnapshot().activeSession!;
      expect(active.memory_preference_ids).toEqual([pref.id]);
      const instructions = () =>
        value(practiceInstructions(active, value(store.practiceContext(repeat)))).reference;
      expect(instructions()).toContain(pref.text);
      expect(instructions()).not.toContain(other.text);
      expect(instructions()).not.toContain('Only today');
      const later = value(store.rememberPreference(firstSource, 'Ask one follow-up at a time.'));
      expect(instructions()).not.toContain(later.text);
      expect(value(store.removePreference(first.id, pref.id))).toBe(repeat);
      expect(store.getSnapshot().sessions.find(({ id }) => id === repeat)?.status).toBe(
        'interrupted',
      );
      expect(value(store.practiceContext(repeat)).preferences).toBeUndefined();
      for (const text of ['Use comparisons.', 'Ask for an example.', 'Give brief recaps.'])
        value(store.rememberPreference(firstSource, text));
      expect(store.rememberPreference(firstSource, 'Use another style.').ok).toBe(false);
      value(store.deleteSession(firstSource));
      store = openLocalLibrary(adapter);
      const sessions = store.getSnapshot().sessions;
      expect(agentPreferences(first, sessions)).toEqual([]);
      expect(agentPreferences(second, sessions)[0]?.id).toBe(other.id);
      expect(JSON.stringify(sessions)).not.toContain(later.text);
      expect(JSON.stringify(sessions)).not.toContain('Only today');
      expect(db.prepare('SELECT count(*) AS count FROM practice_turns').get()).toEqual({
        count: 0,
      });
    } finally {
      db.close();
    }
  });

  it('migrates, resumes, and atomically applies the exact reviewed agent edit', () => {
    const { db, adapter } = sqlite();
    try {
      let store = openLocalLibrary(adapter);
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const setup = value(
        store.saveGoal('Discuss rock types.', 'Original notes.', undefined, details),
      );
      const agent = value(store.publishDraft(setup.id, setup.revision));
      db.exec(
        `${dropRevisionMetadata} DROP TABLE inference_activity; DROP TABLE agent_edit_drafts; PRAGMA user_version = 6;`,
      );
      store = openLocalLibrary(adapter);
      const edit = value(
        store.saveAgentEdit(
          agent.id,
          agent.revision,
          { ...agent.brief, name: 'Rock discussions' },
          null,
        ),
      );
      expect(store.saveAgentEdit(agent.id, agent.revision, edit.brief, null).ok).toBe(false);
      const revised = value(
        store.saveAgentEdit(
          agent.id,
          agent.revision,
          {
            ...edit.brief,
            scope: { ...edit.brief.scope, include: ['Mineral composition'] },
          },
          edit,
          'fixture/revision-model',
        ),
      );
      expect(store.publishAgentEdit(agent.id, edit, 'update').ok).toBe(false);
      store = openLocalLibrary(adapter);
      expect(store.getSnapshot().agents[0]).toEqual(agent);
      expect(store.getSnapshot().agentEdits[agent.id]).toEqual(revised);
      expect(store.applyBriefEdit(agent.id, agent.revision, revised.brief, 'update').ok).toBe(
        false,
      );
      const sessionId = value(
        store.beginSession({
          agent,
          connection,
          intention: 'refresh',
          focus: 'Rock formation',
          minutes: 5,
          situation: '',
        }),
      );
      const originalContext = value(store.practiceContext(sessionId));
      expect(originalContext.compiledPrompt).toBe(compileAgentPrompt(agent.brief));
      expect(store.publishAgentEdit(agent.id, revised, 'update')).toMatchObject({
        ok: false,
        error: { code: 'interaction_busy' },
      });
      value(store.endSession(sessionId));
      const updated = value(store.publishAgentEdit(agent.id, revised, 'update'));
      expect(updated).toMatchObject({
        revision: 2,
        memory_epoch: 0,
        brief: revised.brief,
        notes: agent.notes,
      });
      const revisedConfig = value(store.briefConfiguration(updated.id, updated.revision));
      expect(revisedConfig).toMatchObject({
        draftingModel: 'fixture/revision-model',
        fieldOrigins: {
          name: 'user_edit',
          'scope.include.0': 'suggested',
          primary_objective: 'stated',
        },
      });
      expect(revisedConfig.configHash).not.toBe(
        value(store.briefConfiguration(agent.id, 1)).configHash,
      );
      expect(store.publishAgentEdit(agent.id, revised, 'update').ok).toBe(false);

      const goalEdit = value(
        store.saveAgentEdit(
          updated.id,
          updated.revision,
          {
            ...updated.brief,
            primary_objective: 'Prepare a discussion about erosion.',
          },
          null,
        ),
      );
      expect(store.publishAgentEdit(updated.id, goalEdit, 'update').ok).toBe(false);
      const separate = value(store.publishAgentEdit(updated.id, goalEdit, 'new_agent'));
      expect(separate.id).not.toBe(agent.id);
      expect(separate.notes).toBe('');
      expect(store.publishAgentEdit(updated.id, goalEdit, 'new_agent').ok).toBe(false);

      const repurpose = value(
        store.saveAgentEdit(updated.id, updated.revision, goalEdit.brief, null),
      );
      const same = value(store.publishAgentEdit(updated.id, repurpose, 'repurpose'));
      expect(same).toMatchObject({ id: agent.id, revision: 3, memory_epoch: 1 });
      store = openLocalLibrary(adapter);
      const restored = store.getSnapshot();
      expect(restored.agents).toHaveLength(2);
      expect(restored.agentEdits).toEqual({});
      expect(restored.sessions[0]?.agent_id).toBe(agent.id);
      expect(store.briefForSession(restored.sessions[0]!)).toEqual(agent.brief);
      expect(value(store.practiceContext(sessionId))).toEqual(originalContext);
      const discarded = value(
        store.saveAgentEdit(same.id, same.revision, { ...same.brief, name: 'Discard this' }, null),
      );
      value(store.discardAgentEdit(same.id, discarded));
      const replaced = value(
        store.saveAgentEdit(same.id, same.revision, { ...same.brief, name: 'Replace this' }, null),
      );
      expect(replaced.id).not.toBe(discarded.id);
      expect(store.publishAgentEdit(same.id, discarded, 'update').ok).toBe(false);
      value(store.deleteAgent(same.id));
      expect(openLocalLibrary(adapter).getSnapshot().agentEdits).toEqual({});
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('removes transcripts and sessions atomically, fences recap work, and recomputes the revisit anchor', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-09T12:00:00Z'));
    const { db, adapter } = sqlite();
    try {
      let store = openLocalLibrary(adapter);
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const draft = value(
        store.saveGoal('Discuss rock types.', 'Notes to revise.', undefined, details),
      );
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const current = () => store.getSnapshot().agents[0]!;
      const quote = 'Raw sample word sequence kept in the transcript.';
      const begin = (saveTranscript: boolean) =>
        value(
          store.beginSession({
            agent: current(),
            connection,
            intention: 'refresh',
            focus: 'Rock formation',
            minutes: 5,
            situation: '',
            saveTranscript,
          }),
        );
      const finish = (id: SessionId) => {
        value(
          store.recordPracticeTurn(id, {
            sequence: 1,
            role: 'user',
            text: quote,
            delivery: 'final',
          }),
        );
        value(store.endSession(id));
        value(store.updateRecap(id, 1, 'pending'));
      };
      value(
        store.saveRevisitSchedule(
          agent.id,
          {
            enabled: true,
            notify: true,
            cadenceDays: 7,
            localTime: '18:00',
            timeZone: 'UTC',
          },
          0,
        ),
      );
      const earlier = begin(false);
      finish(earlier);
      vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
      value(store.saveNotes(agent.id, 'Current notes.'));
      const transcript = begin(true);
      finish(transcript);
      value(
        store.updateRecap(transcript, 1, 'ready', {
          covered: ['Mineral composition', quote],
          takeaways: [quote, 'Compare rock textures.'],
          takeaway_roles: ['user', 'assistant'],
          revisit_questions: [],
          next_conversation: 'Which textures differ?',
          coverage: 'complete',
          evidence_mode: 'retained_turns',
          source_turn_sequences: [1],
          expression_suggestion: { text: 'Compare the grains.', turn_sequence: 1 },
        }),
      );
      const dependent = begin(false);
      expect(value(store.practiceContext(dependent)).memory?.[0]?.source.session_id).toBe(
        transcript,
      );
      expect(value(store.deleteTranscript(transcript)).stopped).toBe(dependent);
      expect(
        store.recordPracticeTurn(dependent, {
          sequence: 1,
          role: 'user',
          text: 'Late audio.',
          delivery: 'final',
        }).ok,
      ).toBe(false);
      expect(value(store.retainedPracticeTurns(transcript))).toEqual([]);
      store = openLocalLibrary(adapter);
      const sessions = () => store.getSnapshot().sessions;
      expect(sessions().find(({ id }) => id === transcript)).toMatchObject({
        transcript_deleted: true,
        save_transcript: false,
        recap_version: 2,
        recap: {
          covered: ['Mineral composition'],
          takeaways: ['Compare rock textures.'],
          takeaway_roles: ['assistant'],
          evidence_mode: 'source_deleted',
          coverage: 'partial',
          expression_suggestion: { text: 'Compare the grains.' },
        },
      });
      const record = JSON.stringify(sessions().find(({ id }) => id === transcript));
      expect(record).not.toContain(quote);
      expect(record).not.toContain('source_turn_sequences');
      expect(record).not.toContain('turn_sequence');
      expect(current().last_discussed_at).toBe('2026-11-10T12:00:00.000Z');
      value(store.deleteSession(transcript));
      expect(agentMemory(current(), sessions())).toEqual([]);
      expect(current().last_discussed_at).toBe('2026-11-09T12:00:00.000Z');
      expect(revisitDue(current(), store.getSnapshot().revisitSchedules[agent.id])).toBe(
        Date.parse('2026-11-16T18:00:00Z'),
      );
      value(store.deleteSession(earlier));
      expect(store.updateRecap(earlier, 1, 'pending').ok).toBe(false);
      expect(current().last_discussed_at).toBeNull();
      expect(db.prepare('SELECT count(*) AS count FROM notes_revisions').get()).toEqual({
        count: 1,
      });
      value(store.deleteAgent(agent.id));
      const restored = openLocalLibrary(adapter).getSnapshot();
      expect(restored).toMatchObject({ agents: [], sessions: [], revisitSchedules: {} });
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    } finally {
      db.close();
      vi.useRealTimers();
    }
  });

  it('resumes an interrupted local reset, blocks writes until cleanup, and preserves the ID high-water mark', async () => {
    const { db, adapter } = sqlite();
    try {
      let store = openLocalLibrary(adapter);
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const draft = value(store.saveGoal('Discuss rock types.', 'Old notes.', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const session = value(
        store.beginSession({
          agent,
          connection,
          intention: 'refresh',
          focus: 'Rocks',
          minutes: 5,
          situation: '',
          saveTranscript: true,
        }),
      );
      value(
        store.recordPracticeTurn(session, {
          sequence: 1,
          role: 'user',
          text: 'Stored private turn.',
          delivery: 'final',
        }),
      );
      value(store.setTranscriptDefault(true));
      const review = value(store.saveGoal('Reviewed but not activated.', '', undefined, details));
      value(store.reset());
      store = openLocalLibrary(adapter);
      expect(store.getSnapshot()).toMatchObject({
        resetPending: true,
        transcriptDefault: false,
        agents: [],
        drafts: [],
        sessions: [],
      });
      expect(store.saveGoal('Late goal.').ok).toBe(false);
      expect(store.publishDraft(review.id, review.revision).ok).toBe(false);
      expect(store.publishDraft(draft.id, draft.revision).ok).toBe(false);
      expect(
        store.recordPracticeTurn(session, {
          sequence: 2,
          role: 'user',
          text: 'Late voice.',
          delivery: 'final',
        }).ok,
      ).toBe(false);
      expect(db.prepare('SELECT count(*) AS count FROM practice_turns').get()).toEqual({
        count: 0,
      });
      const clearReminders = vi.fn(async () => true);
      const denied = async (): Promise<Result<void>> => ({
        ok: false,
        error: { code: 'storage_unavailable', message: 'Keychain locked.' },
      });
      expect(await resumeLocalReset(store, denied, clearReminders)).toEqual(await denied());
      expect(store.getSnapshot().resetPending).toBe(true);
      store = openLocalLibrary(adapter);
      const clearKey = vi.fn(async (): Promise<Result<void>> => ({ ok: true, value: undefined }));
      const cleanup = resumeLocalReset(store, clearKey, clearReminders);
      expect(resumeLocalReset(store, clearKey, clearReminders)).toBe(cleanup);
      value(await cleanup);
      expect(clearKey).toHaveBeenCalledOnce();
      expect(openLocalLibrary(adapter).getSnapshot().resetPending).toBe(false);
      expect(store.publishDraft(review.id, review.revision).ok).toBe(false);
      expect(db.prepare('SELECT count(*) AS count FROM activations').get()).toEqual({ count: 0 });
      expect(value(store.saveGoal('A new goal.')).id).not.toBe(draft.id);
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('migrates a v4 library and persists revisit settings, snooze, and archive', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-09T12:00:00Z'));
    const { db, adapter } = sqlite();
    try {
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      let store = openLocalLibrary(adapter);
      const draft = value(store.saveGoal('Revisit rock types.', '', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      db.exec(
        `${dropRevisionMetadata} DROP TABLE inference_activity; DROP TABLE agent_edit_drafts; DROP TABLE revisit_schedules; ALTER TABLE settings DROP COLUMN reset_pending; PRAGMA user_version = 4;`,
      );
      store = openLocalLibrary(adapter);
      expect(store.getSnapshot().agents[0]).toEqual(agent);
      expect(store.getSnapshot().revisitSchedules).toEqual({});
      const current = () => store.getSnapshot().agents[0]!;
      const schedule = () => store.getSnapshot().revisitSchedules[agent.id];
      const due = () => revisitDue(current(), schedule());
      const begin = () =>
        value(
          store.beginSession({
            agent: current(),
            connection,
            intention: 'prepare',
            focus: 'Rock formation',
            minutes: 5,
            situation: 'Discuss rocks with friends.',
            saveTranscript: false,
          }),
        );
      const preferences = {
        enabled: true,
        notify: true,
        cadenceDays: 7,
        localTime: '18:00',
        timeZone: 'UTC',
      };
      expect(
        store.saveRevisitSchedule(agent.id, { ...preferences, timeZone: 'Invalid/Zone' }, 0).ok,
      ).toBe(false);
      value(store.saveRevisitSchedule(agent.id, preferences, 0));
      expect(due()).toBe(Date.parse('2026-11-16T18:00:00Z'));
      expect(store.snoozeRevisit(agent.id, 1).ok).toBe(false);
      vi.setSystemTime(new Date('2026-11-17T12:00:00Z'));
      value(store.snoozeRevisit(agent.id, 1));
      expect(store.snoozeRevisit(agent.id, 1).ok).toBe(false);
      store = openLocalLibrary(adapter);
      expect(due()).toBe(Date.parse('2026-11-18T18:00:00Z'));
      const empty = begin();
      value(store.endSession(empty));
      expect(current().last_discussed_at).toBeNull();
      const interrupted = begin();
      value(
        store.recordPracticeTurn(interrupted, {
          sequence: 1,
          role: 'user',
          text: 'A real turn.',
          delivery: 'final',
        }),
      );
      store = openLocalLibrary(adapter);
      expect(store.getSnapshot().sessions[0]).toMatchObject({
        status: 'interrupted',
        finalized_user_turn_count: 1,
      });
      expect(due()).toBe(Date.parse('2026-11-18T18:00:00Z'));
      const completed = begin();
      value(
        store.recordPracticeTurn(completed, {
          sequence: 1,
          role: 'user',
          text: 'A real turn.',
          delivery: 'final',
        }),
      );
      value(store.endSession(completed));
      expect(due()).toBe(Date.parse('2026-11-24T18:00:00Z'));
      expect(schedule()?.snoozedUntil).toBeNull();
      value(store.setAgentArchived(agent.id, true));
      store = openLocalLibrary(adapter);
      expect(current().archived).toBe(true);
      value(store.setAgentArchived(agent.id, false));
      expect(schedule()).toMatchObject({ enabled: false, notify: false });
      expect(due()).toBeNull();
      expect(store.getSnapshot().sessions).toHaveLength(3);
    } finally {
      db.close();
      vi.useRealTimers();
    }
  });

  it('carries transcript-off recap memory across restart, isolates agents, and enforces reset boundaries', () => {
    const { db, adapter } = sqlite();
    try {
      let store = openLocalLibrary(adapter);
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      function publish(goal: string) {
        const draft = value(store.saveGoal(goal, '', undefined, details));
        return value(store.publishDraft(draft.id, draft.revision));
      }
      const first = publish('Discuss rock types.');
      const second = publish('Compare local landforms.');
      const begin = (agent: Agent) =>
        value(
          store.beginSession({
            agent,
            connection,
            intention: 'refresh',
            focus: 'Rock formation',
            minutes: 5,
            situation: '',
            saveTranscript: false,
          }),
        );
      function finish(agent: Agent) {
        const id = begin(agent);
        value(
          store.recordPracticeTurn(id, {
            sequence: 1,
            role: 'user',
            text: 'Raw statement kept in RAM.',
            delivery: 'final',
          }),
        );
        value(store.endSession(id, true));
        value(store.updateRecap(id, 1, 'pending'));
        return id;
      }
      function recap(id: SessionId, concept: string) {
        value(
          store.updateRecap(id, 1, 'ready', {
            covered: [concept],
            takeaways: [],
            revisit_questions: ['What affects cooling rate?'],
            next_conversation: 'Compare cooling processes.',
            coverage: 'partial',
            evidence_mode: 'validated_ephemeral',
          }),
        );
      }
      const firstSource = finish(first);
      recap(firstSource, 'Basalt formation');
      const beforeReset = value(store.rememberPreference(firstSource, 'Use a geological analogy.'));
      recap(finish(second), 'River terrace formation');
      store = openLocalLibrary(adapter);

      const later = finish(first);
      const repeat = begin(first);
      const session = store.getSnapshot().activeSession!;
      expect(session.memory_sources).toEqual([{ session_id: firstSource, recap_version: 1 }]);
      const memory = value(store.practiceContext(repeat)).memory;
      expect(memory).toMatchObject([{ coverage: 'partial', concepts: ['Basalt formation'] }]);
      const instructions = value(
        practiceInstructions(session, value(store.practiceContext(repeat))),
      );
      expect(instructions.reference).toContain('What affects cooling rate?');
      expect(instructions.reference).toContain(beforeReset.text);
      expect(JSON.stringify(instructions)).not.toContain('River terrace formation');
      expect(JSON.stringify(instructions)).not.toContain('Raw statement kept in RAM.');
      expect(instructions.text).not.toContain(beforeReset.text);
      expect(db.prepare('SELECT count(*) AS count FROM practice_turns').get()).toEqual({
        count: 0,
      });
      expect(JSON.stringify(session)).not.toContain('Basalt formation');
      const changedSource = store
        .getSnapshot()
        .sessions.map((item) => (item.id === firstSource ? { ...item, recap_version: 2 } : item));
      expect(agentMemory(first, changedSource, session.memory_sources)).toEqual([]);

      value(store.pauseSession(repeat, true));
      expect(value(store.resetMemory(first.id, first.memory_epoch))).toBe(repeat);
      expect(
        store.recordPracticeTurn(repeat, {
          sequence: 1,
          role: 'user',
          text: 'Late recognition.',
          delivery: 'final',
        }).ok,
      ).toBe(false);
      expect(store.resetMemory(first.id, first.memory_epoch).ok).toBe(false);
      expect(store.getSnapshot().sessions.find(({ id }) => id === repeat)?.status).toBe(
        'interrupted',
      );
      expect(value(store.practiceContext(repeat)).memory).toBeUndefined();
      recap(later, 'Late prior-epoch recap');
      store = openLocalLibrary(adapter);
      const state = store.getSnapshot();
      const reset = state.agents.find(({ id }) => id === first.id)!;
      expect(reset.memory_epoch).toBe(1);
      expect(state.sessions.find(({ id }) => id === later)?.recap).toBeTruthy();
      expect(nextFocus(reset, state.sessions).source).toBe('brief');
      expect(agentMemory(reset, state.sessions)).toEqual([]);
      expect(agentPreferences(reset, state.sessions)).toEqual([]);
      expect(JSON.stringify(state.sessions)).not.toContain(beforeReset.text);
      expect(agentMemory(second, state.sessions)[0]?.concepts).toEqual(['River terrace formation']);
      const fresh = finish(reset);
      recap(fresh, 'Fresh epoch concept');
      const remembered = value(store.rememberPreference(fresh, 'Use a familiar example first.'));
      expect(agentPreferences(reset, store.getSnapshot().sessions)[0]?.id).toBe(remembered.id);
      expect(store.rememberPreference(firstSource, 'Reuse an old session.').ok).toBe(false);
      const edit = value(
        store.saveAgentEdit(
          reset.id,
          reset.revision,
          {
            ...reset.brief,
            primary_objective: 'Explore erosion mechanisms.',
          },
          null,
        ),
      );
      const revised = value(store.publishAgentEdit(reset.id, edit, 'repurpose'));
      expect(agentMemory(revised, store.getSnapshot().sessions)).toEqual([]);
      expect(agentPreferences(revised, store.getSnapshot().sessions)).toEqual([]);
      expect(JSON.stringify(openLocalLibrary(adapter).getSnapshot().sessions)).not.toContain(
        remembered.text,
      );
      expect(value(store.practiceContext(begin(revised))).memory).toBeUndefined();
    } finally {
      db.close();
    }
  });

  it('restores a transcript-off recap and makes only retained pending sources retryable', () => {
    const { db, adapter } = sqlite();
    try {
      const store = openLocalLibrary(adapter);
      const draft = store.saveGoal('Discuss rock types.', '', undefined, details);
      if (!draft.ok) throw new Error(draft.error.message);
      const agent = store.publishDraft(draft.value.id, draft.value.revision);
      if (!agent.ok) throw new Error(agent.error.message);
      const ids = [false, true, false].map((saveTranscript, index) => {
        const started = store.beginSession({
          agent: agent.value,
          connection,
          intention: 'refresh',
          focus: 'Basalt',
          minutes: 5,
          situation: '',
          saveTranscript,
        });
        if (!started.ok) throw new Error(started.error.message);
        expect(
          store.recordPracticeTurn(started.value, {
            sequence: 1,
            role: 'user',
            text: 'Raw speech fixture.',
            delivery: 'final',
          }).ok,
        ).toBe(true);
        expect(store.endSession(started.value).ok).toBe(true);
        expect(store.updateRecap(started.value, 2, 'pending').ok).toBe(false);
        expect(store.updateRecap(started.value, 1, 'pending').ok).toBe(true);
        if (index === 0)
          expect(
            store.updateRecap(started.value, 1, 'ready', {
              covered: ['Rock formation'],
              takeaways: [],
              revisit_questions: [],
              next_conversation: 'Compare basalt with granite.',
              coverage: 'complete',
              evidence_mode: 'validated_ephemeral',
            }).ok,
          ).toBe(true);
        return started.value;
      });
      const reopened = openLocalLibrary(adapter);
      const sessions = reopened.getSnapshot().sessions;
      const find = (index: number) => sessions.find((session) => session.id === ids[index]);
      expect(find(0)).toMatchObject({
        recap_status: 'ready',
        recap: { evidence_mode: 'validated_ephemeral' },
      });
      expect(find(1)).toMatchObject({ recap_status: 'failed_retryable', recap: null });
      expect(find(2)).toMatchObject({ recap_status: 'unavailable_source_lost', recap: null });
      expect(reopened.retainedPracticeTurns(ids[0]!)).toEqual({ ok: true, value: [] });
      expect(reopened.retainedPracticeTurns(ids[1]!)).toMatchObject({
        ok: true,
        value: [{ text: 'Raw speech fixture.' }],
      });
      expect(JSON.stringify(sessions)).not.toContain('Raw speech fixture.');
    } finally {
      db.close();
    }
  });
  it('retains explicitly saved context across restart and scopes it to the source agent', () => {
    const { db, adapter } = sqlite();
    const value = <T>(result: Result<T>) => {
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    };
    try {
      const store = openLocalLibrary(adapter);
      const draft = value(store.saveGoal('Discuss rock types clearly.', '', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const otherDraft = value(store.saveGoal('Discuss database indexes.', '', undefined, details));
      const other = value(store.publishDraft(otherDraft.id, otherDraft.revision));
      const start = {
        connection,
        intention: 'build',
        focus: 'How rocks form',
        minutes: 5,
        situation: '',
        saveTranscript: false,
      } as const;
      const source = value(store.beginSession({ ...start, agent }));
      expect(store.rememberContext(source, 1, 'Unfinished').ok).toBe(false);
      value(
        store.recordPracticeTurn(source, {
          sequence: 1,
          role: 'user',
          text: 'Remember that our workshop uses basalt.',
          delivery: 'final',
        }),
      );
      const note = value(store.rememberContext(source, 1, 'Our workshop uses basalt.'));
      expect(value(store.rememberContext(source, 1, 'our workshop uses basalt.')).id).toBe(note.id);
      expect(value(store.practiceContext(source)).contextNotes).toEqual([note]);
      expect(value(store.retainedPracticeTurns(source))).toEqual([]);
      const reopened = openLocalLibrary(adapter);
      expect(reopened.rememberContext(source, 1, 'Late result').ok).toBe(false);
      expect(agentContextNotes(agent, reopened.getSnapshot().sessions)).toEqual([
        { ...note, source },
      ]);

      const unrelated = value(reopened.beginSession({ ...start, agent: other }));
      expect(value(reopened.practiceContext(unrelated)).contextNotes).toBeUndefined();
      value(reopened.endSession(unrelated));

      const repeat = value(reopened.beginSession({ ...start, agent }));
      const active = reopened.getSnapshot().activeSession!;
      const instructions = value(
        practiceInstructions(active, value(reopened.practiceContext(repeat))),
      );
      expect(JSON.parse(instructions.reference.split('\n')[1]!)).toMatchObject({
        saved_context: [note.text],
      });
      expect(value(reopened.removeContextNote(agent.id, note.id))).toBe(repeat);
      expect(reopened.getSnapshot().activeSession?.status).toBe('interrupted');
      expect(agentContextNotes(agent, openLocalLibrary(adapter).getSnapshot().sessions)).toEqual(
        [],
      );
    } finally {
      db.close();
    }
  });

  it('stores selected source blocks in agent context without transcripts, with atomic limits', () => {
    const { db, adapter } = sqlite();
    try {
      const store = openLocalLibrary(adapter);
      const value = <T>(result: Result<T>) => {
        if (!result.ok) throw new Error(result.error.message);
        return result.value;
      };
      const draft = value(store.saveGoal('Discuss rock types clearly.', '', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const start = {
        agent,
        connection,
        intention: 'build',
        focus: 'How rocks form',
        minutes: 5,
        situation: '',
        saveTranscript: false,
      } as const;
      const session = value(store.beginSession(start));
      const block = {
        text: 'Basalt has a fine-grained texture. '.repeat(21).trim(),
        web_source: {
          url: 'https://museum.example/basalt',
          title: 'City Museum',
          heading: 'Texture',
        },
      };
      expect(store.rememberWebContext(session, 1, [block]).ok).toBe(false);
      value(
        store.recordPracticeTurn(session, {
          sequence: 1,
          role: 'user',
          text: 'Save those search results.',
          delivery: 'final',
        }),
      );
      expect(value(store.rememberWebContext(session, 1, [block, block]))).toBe(1);
      expect(value(store.rememberWebContext(session, 1, [block]))).toBe(0);
      for (let index = 0; index < 4; index++)
        value(store.rememberContext(session, 1, `Personal note ${index}`));
      expect(
        store.rememberWebContext(session, 1, [
          { ...block, text: 'First additional excerpt' },
          { ...block, text: 'Second additional excerpt' },
        ]).ok,
      ).toBe(false);
      const reopened = openLocalLibrary(adapter);
      expect(value(reopened.retainedPracticeTurns(session))).toEqual([]);
      const notes = agentContextNotes(agent, reopened.getSnapshot().sessions);
      expect(notes).toHaveLength(5);
      const saved = notes.find((note) => note.web_source)!;
      expect(saved).toMatchObject({ ...block, source: session });
      const next = value(reopened.beginSession(start));
      const context = value(
        practiceInstructions(
          reopened.getSnapshot().activeSession!,
          value(reopened.practiceContext(next)),
        ),
      );
      expect(JSON.parse(context.reference.split('\n')[1]!).saved_context).toContainEqual({
        excerpt: block.text,
        source: block.web_source,
      });
      expect(value(reopened.removeContextNote(agent.id, saved.id))).toBe(next);
      expect(
        agentContextNotes(agent, openLocalLibrary(adapter).getSnapshot().sessions),
      ).toHaveLength(4);
    } finally {
      db.close();
    }
  });

  it('migrates saved agents and preserves attachments across sessions until removal', () => {
    const { db, adapter } = sqlite();
    const value = <T>(result: Result<T>) => {
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    };
    try {
      let store = openLocalLibrary(adapter);
      const draft = value(
        store.saveGoal('Discuss rock types clearly.', 'Existing notes', undefined, details),
      );
      const existing = value(store.publishDraft(draft.id, draft.revision));
      const otherDraft = value(store.saveGoal('Discuss other topics.', '', undefined, details));
      const other = value(store.publishDraft(otherDraft.id, otherDraft.revision));
      db.exec('ALTER TABLE agents DROP COLUMN attachments; PRAGMA user_version = 16;');
      store = openLocalLibrary(adapter);
      expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 17 });
      expect(store.getSnapshot().agents[0]).toEqual(existing);
      const file = {
        name: 'Lab manual.txt',
        text: 'Use the local specimen. '.repeat(200).trim(),
        excerpt: false,
      };
      value(store.saveAgentAttachments(existing.id, [file], existing));
      expect(store.saveAgentAttachments(existing.id, [], existing).ok).toBe(false);

      store = openLocalLibrary(adapter);
      const agent = store.getSnapshot().agents[0]!;
      expect(agent).toMatchObject({ notes: 'Existing notes', attachments: [file] });
      const start = {
        connection,
        intention: 'build',
        focus: 'How rocks form',
        minutes: 5,
        situation: '',
      } as const;
      const temporary = { name: 'Today.txt', text: 'Today’s reading.' };
      const first = value(store.beginSession({ ...start, agent, attachments: [temporary] }));
      const context = value(store.practiceContext(first));
      expect(context).toMatchObject({
        notes: '',
        savedAttachments: [file],
        attachments: [temporary],
      });
      expect(store.saveAgentAttachments(agent.id, [], agent).ok).toBe(false);
      const prompt = value(practiceInstructions(store.getSnapshot().activeSession!, context));
      expect(prompt.reference).toContain(temporary.text);
      expect(prompt.reference).not.toContain(file.text);
      expect(prompt.savedAttachments).toEqual([file]);
      value(store.endSession(first));

      const second = value(store.beginSession({ ...start, agent }));
      expect(value(store.practiceContext(second))).toMatchObject({ savedAttachments: [file] });
      expect(value(store.practiceContext(second)).attachments).toBeUndefined();
      value(store.endSession(second));
      const unrelated = value(store.beginSession({ ...start, agent: other }));
      expect(value(store.practiceContext(unrelated)).savedAttachments).toBeUndefined();
      value(store.endSession(unrelated));

      value(store.saveAgentAttachments(agent.id, [], agent));
      store = openLocalLibrary(adapter);
      expect(store.getSnapshot().agents[0]?.attachments).toBeUndefined();
      expect(db.prepare('SELECT attachments FROM agents WHERE id = ?').get(agent.id)).toEqual({
        attachments: '[]',
      });
    } finally {
      db.close();
    }
  });

  it('publishes a resumed draft’s attachments with its agent for future practice', () => {
    const { db, adapter } = sqlite();
    const value = <T>(result: Result<T>) => {
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    };
    try {
      let store = openLocalLibrary(adapter);
      const attachments = [
        { name: 'Field notes.txt', text: 'Identify three local rocks.', excerpt: false },
      ];
      const draft = value(
        store.saveGoal('Discuss geology.', '', undefined, { ...details, attachments }),
      );
      store = openLocalLibrary(adapter);
      expect(store.getSnapshot().drafts).toEqual([draft]);
      const saved = value(store.publishDraft(draft.id, draft.revision));
      store = openLocalLibrary(adapter);
      const agent = store.getSnapshot().agents[0]!;
      expect(agent).toEqual({ ...saved, attachments });
      expect(store.getSnapshot().drafts).toEqual([]);
      const session = value(
        store.beginSession({
          agent,
          connection,
          intention: 'build',
          focus: 'How rocks form',
          minutes: 5,
          situation: '',
        }),
      );
      expect(value(store.practiceContext(session)).savedAttachments).toEqual(attachments);
    } finally {
      db.close();
    }
  });

  it('keeps reviewed attachments through pause and resume without saving or carrying them forward', () => {
    const { db, adapter } = sqlite();
    const value = <T>(result: Result<T>) => {
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    };
    try {
      const store = openLocalLibrary(adapter);
      const draft = value(store.saveGoal('Discuss rock types clearly.', '', undefined, details));
      const agent = value(store.publishDraft(draft.id, draft.revision));
      const start = {
        agent,
        connection,
        intention: 'build',
        focus: 'How rocks form',
        minutes: 5,
        situation: '',
        saveTranscript: true,
      } as const;
      const file = { name: 'field-notes.txt', text: 'Observations from an earlier field trip.' };
      const id = value(store.beginSession({ ...start, attachments: [file] }));
      value(store.pauseSession(id, true));
      expect(value(store.practiceContext(id)).attachments).toEqual([file]);
      value(store.resumePractice(id));
      expect(value(store.practiceContext(id)).attachments).toEqual([file]);
      const record = db.prepare('SELECT record FROM practice_sessions WHERE id = ?').get(id);
      expect(JSON.stringify(record)).not.toContain(file.name);
      expect(JSON.stringify(record)).not.toContain(file.text);
      expect(store.getSnapshot().activeSession).not.toHaveProperty('attachments');
      value(store.endSession(id));
      expect(value(store.practiceContext(id)).attachments).toBeUndefined();
      expect(
        value(store.practiceContext(value(store.beginSession(start)))).attachments,
      ).toBeUndefined();
    } finally {
      db.close();
    }
  });

  it('pins all three session modes to the same brief, honors transcript choice, and interrupts an abandoned session', () => {
    const { db, adapter } = sqlite();
    try {
      const store = openLocalLibrary(adapter);
      const draft = store.saveGoal(
        'Discuss rock types clearly.',
        'Original basalt notes.',
        undefined,
        details,
      );
      if (!draft.ok) throw new Error(draft.error.message);
      const published = store.publishDraft(draft.value.id, draft.value.revision);
      if (!published.ok) throw new Error(published.error.message);
      const agent = published.value;
      for (const intention of ['build', 'refresh', 'prepare'] as const) {
        const saveTranscript = intention === 'prepare';
        const result = store.beginSession({
          agent,
          connection,
          intention,
          focus: 'How rocks form',
          minutes: 5,
          situation: 'Explain rock formation to friends.',
          useNotes: true,
          saveTranscript,
        });
        if (!result.ok) throw new Error(result.error.message);
        const context = store.practiceContext(result.value);
        const session = store.getSnapshot().activeSession;
        if (!context.ok || !session) throw new Error('Session context unavailable.');
        expect(context.value.compiledPrompt).toBe(compileAgentPrompt(agent.brief));
        expect(context.value.notes).toBe(agent.notes);
        expect(practiceInstructions(session, context.value)).toMatchObject({
          ok: true,
          value: { reference: expect.stringContaining(`"intention":"${intention}"`) },
        });
        const turn = {
          sequence: 1,
          role: 'user',
          text: `Synthetic speech for ${intention}.`,
          delivery: 'final',
        } as const;
        expect(store.recordPracticeTurn(result.value, turn).ok).toBe(true);
        expect(store.recordPracticeTurn(result.value, turn).ok).toBe(false);
        expect(store.retainedPracticeTurns(result.value)).toEqual({
          ok: true,
          value: saveTranscript ? [turn] : [],
        });
        if (saveTranscript) expect(store.pauseSession(result.value, true).ok).toBe(true);
        else {
          expect(() =>
            db
              .prepare(
                "INSERT INTO practice_turns(session_id,sequence,role,text,delivery) VALUES(?,2,'user','invalid','final')",
              )
              .run(result.value),
          ).toThrow(/FOREIGN KEY/);
          expect(store.endSession(result.value).ok).toBe(true);
        }
      }
      const reopened = openLocalLibrary(adapter);
      expect(reopened.getSnapshot().activeSession).toBeNull();
      const sessions = reopened.getSnapshot().sessions;
      expect(sessions.map(({ intention, status }) => [intention, status])).toEqual([
        ['prepare', 'interrupted'],
        ['refresh', 'completed'],
        ['build', 'completed'],
      ]);
      expect(
        sessions.every(({ finalized_user_turn_count }) => finalized_user_turn_count === 1),
      ).toBe(true);
      const persisted = JSON.stringify(db.prepare('SELECT record FROM practice_sessions').all());
      expect(persisted).not.toContain('Synthetic speech');
      expect(db.prepare('SELECT count(*) AS total FROM practice_turns').get()).toEqual({
        total: 1,
      });
      expect(reopened.saveNotes(agent.id, 'Revised notes.').ok).toBe(true);
      expect(reopened.practiceContext(sessions[0]!.id)).toMatchObject({
        ok: true,
        value: { notes: agent.notes },
      });
      expect(reopened.getSnapshot().agents[0]?.brief).toEqual(agent.brief);
    } finally {
      db.close();
    }
  });

  it('refuses to resume after the pause window and keeps the session interrupted', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-09T12:00:00Z'));
    const { db, adapter } = sqlite();
    try {
      const store = openLocalLibrary(adapter);
      const draft = store.saveGoal('Discuss rocks.', '', undefined, details);
      if (!draft.ok) throw new Error(draft.error.message);
      const published = store.publishDraft(draft.value.id, draft.value.revision);
      if (!published.ok) throw new Error(published.error.message);
      const result = store.beginSession({
        agent: published.value,
        connection,
        intention: 'refresh',
        focus: 'Basalt',
        minutes: 5,
        situation: '',
      });
      if (!result.ok) throw new Error(result.error.message);
      vi.advanceTimersByTime(20_000);
      expect(store.pauseSession(result.value, true).ok).toBe(true);
      vi.advanceTimersByTime(5 * 60_000);
      expect(store.resumePractice(result.value)).toMatchObject({
        ok: false,
        error: { code: 'source_lost' },
      });
      expect(store.getSnapshot().activeSession).toMatchObject({ status: 'paused' });
      expect(store.pauseSession(result.value, false)).toMatchObject({
        ok: false,
        error: { code: 'source_lost' },
      });
      expect(store.getSnapshot().sessions[0]).toMatchObject({
        status: 'interrupted',
        active_seconds: 20,
      });
    } finally {
      db.close();
      vi.useRealTimers();
    }
  });
  it('reopens a draft, atomically publishes it once, and restores its agent, notes, and preference', () => {
    const directory = mkdtempSync(join(tmpdir(), 'repartee-library-'));
    const path = join(directory, 'library.sqlite');
    try {
      const first = sqlite(path);
      const initial = openLocalLibrary(first.adapter);
      expect(initial.getSnapshot()).toMatchObject({
        agents: [],
        drafts: [],
        transcriptDefault: false,
      });
      const draft = initial.saveGoal(
        'Keep rock types fresh.',
        'Review basalt.',
        undefined,
        details,
      );
      if (!draft.ok) throw new Error(draft.error.message);
      expect(initial.setTranscriptDefault(true).ok).toBe(true);
      // Early simulator builds had the same library tables without activation receipts.
      first.db.exec(
        `${dropRevisionMetadata} DROP TABLE inference_activity; DROP TABLE agent_edit_drafts; DROP TABLE revisit_schedules; DROP TABLE practice_turns; DROP TABLE practice_sessions; DROP TABLE activations; ALTER TABLE brief_revisions DROP COLUMN field_origins; ALTER TABLE settings DROP COLUMN reset_pending; PRAGMA user_version = 1;`,
      );
      first.db.close();

      const second = sqlite(path);
      const resumed = openLocalLibrary(second.adapter);
      expect(second.db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 17 });
      expect(resumed.getSnapshot().drafts).toEqual([draft.value]);
      expect(resumed.saveGoal('Stale edit.', '', draft.value.id, details, 2).ok).toBe(false);
      const agent = resumed.publishDraft(draft.value.id, draft.value.revision);
      if (!agent.ok) throw new Error(agent.error.message);
      expect(resumed.saveNotes(agent.value.id, 'Review gneiss.').ok).toBe(true);
      second.db.close();

      const third = sqlite(path);
      const restored = openLocalLibrary(third.adapter);
      expect(restored.getSnapshot()).toMatchObject({
        agents: [{ id: agent.value.id, notes: 'Review gneiss.' }],
        drafts: [],
        transcriptDefault: true,
      });
      expect(restored.publishDraft(draft.value.id, draft.value.revision)).toMatchObject({
        ok: true,
        value: { id: agent.value.id },
      });
      expect(restored.getSnapshot().agents).toHaveLength(1);
      expect(third.db.prepare('SELECT compiled_prompt FROM brief_revisions').get()).toEqual({
        compiled_prompt: compileAgentPrompt(agent.value.brief),
      });
      expect(third.db.prepare('SELECT notes FROM notes_revisions ORDER BY revision').all()).toEqual(
        [{ notes: 'Review gneiss.' }],
      );
      third.db.close();
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('rolls back activation when one of its writes fails and leaves the reviewed draft available', () => {
    const { db, adapter } = sqlite();
    try {
      const store = openLocalLibrary(adapter);
      const draft = store.saveGoal('Keep rock types fresh.', 'Review basalt.', undefined, details);
      if (!draft.ok) throw new Error(draft.error.message);
      db.exec(`CREATE TRIGGER reject_activation BEFORE INSERT ON activations
        BEGIN SELECT RAISE(ABORT, 'fixture write failure'); END`);
      expect(store.publishDraft(draft.value.id, draft.value.revision)).toMatchObject({
        ok: false,
        error: { code: 'storage_unavailable' },
      });
      expect(openLocalLibrary(adapter).getSnapshot()).toMatchObject({
        agents: [],
        drafts: [draft.value],
      });
      expect(store.getSnapshot().drafts).toEqual([draft.value]);
      db.exec('DROP TRIGGER reject_activation');
      expect(store.publishDraft(draft.value.id, draft.value.revision).ok).toBe(true);
    } finally {
      db.close();
    }
  });

  it('expires old drafts on startup and rejects writes to discarded revisions', () => {
    const { db, adapter } = sqlite();
    try {
      const store = openLocalLibrary(adapter);
      const draft = store.saveGoal('Refresh older material.');
      if (!draft.ok) throw new Error(draft.error.message);
      const future = new Date(Date.parse(draft.value.updated_at) + 31 * 86_400_000);
      expect(openLocalLibrary(adapter, future).getSnapshot().drafts).toEqual([]);
      const reopened = openLocalLibrary(adapter);
      const second = reopened.saveGoal('Another topic.');
      if (!second.ok) throw new Error(second.error.message);
      expect(reopened.discardDraft(second.value.id, 2).ok).toBe(false);
      expect(reopened.discardDraft(second.value.id, second.value.revision).ok).toBe(true);
      expect(reopened.saveGoal('Stale edit.', '', second.value.id).ok).toBe(false);
      expect(openLocalLibrary(adapter).getSnapshot().drafts).toEqual([]);
    } finally {
      db.close();
    }
  });
});
