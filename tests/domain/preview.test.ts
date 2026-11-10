import { describe, expect, it, vi } from 'vitest';
import { nextFocus } from '@/domain/continuity';
import { fixtureAgents } from '@/fixtures/data';
import { createPreviewStore } from '@/preview/model';

const base = fixtureAgents[0]!;
const start = (store: ReturnType<typeof createPreviewStore>) =>
  store.beginSession({
    agent: base,
    intention: 'build',
    focus: 'A useful focus',
    minutes: 10,
    situation: '',
  });

describe('component preview state boundaries', () => {
  it('retains separate goals and updates a resumed draft with its notes', () => {
    const store = createPreviewStore();
    const a = store.saveGoal('Discuss ecology with friends.', 'Example A');
    const b = store.saveGoal('Rehearse a presentation.', 'Example B');
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.value.id).not.toBe(b.value.id);
    const updated = store.saveGoal(a.value.opening_goal, 'Revised notes', a.value.id);
    expect(updated.ok && updated.value.revision).toBe(2);
    expect(store.getSnapshot().drafts.find((draft) => draft.id === a.value.id)?.notes).toBe(
      'Revised notes',
    );
    expect(store.getSnapshot().drafts.find((draft) => draft.id === b.value.id)?.notes).toBe(
      'Example B',
    );
  });
  it('does not publish invalid drafts or discard the previous state', () => {
    const store = createPreviewStore();
    const before = store.getSnapshot();
    expect(store.saveGoal('   ').ok).toBe(false);
    expect(store.saveGoal('A goal', 'n'.repeat(20_001)).ok).toBe(false);
    expect(store.getSnapshot()).toBe(before);
  });
  it('publishes only the current reviewed draft and carries its notes into a new agent', () => {
    const store = createPreviewStore();
    const initial = store.saveGoal(
      'Explain inflation to friends.',
      'Use grocery prices.',
      undefined,
      {
        area: 'Inflation',
        intention: 'build',
        approach: '',
      },
    );
    if (!initial.ok) throw new Error(initial.error.message);
    const updated = store.saveGoal(
      initial.value.opening_goal,
      initial.value.notes,
      initial.value.id,
      {
        area: 'Everyday inflation',
        intention: 'prepare',
        approach: 'Invite concrete examples.',
      },
    );
    if (!updated.ok) throw new Error(updated.error.message);
    expect(store.publishDraft(initial.value.id, initial.value.revision).ok).toBe(false);
    const result = store.publishDraft(updated.value.id, updated.value.revision);
    expect(result).toMatchObject({
      ok: true,
      value: {
        notes: 'Use grocery prices.',
        brief: {
          name: 'Everyday inflation',
          primary_objective: 'Explain inflation to friends.',
          default_intention: 'prepare',
        },
      },
    });
    expect(store.getSnapshot().drafts).not.toContainEqual(updated.value);
    expect(store.getSnapshot().agents[0]).toEqual(base);
    expect(store.publishDraft(updated.value.id, updated.value.revision).ok).toBe(false);
  });
  it('keeps continuity for a rename and rejects a stale reviewed revision', () => {
    const store = createPreviewStore();
    const result = store.applyBriefEdit(
      base.id,
      1,
      { ...base.brief, name: 'Index discussions' },
      'update',
    );
    expect(result.ok && result.value.memory_epoch).toBe(0);
    const before = store.getSnapshot();
    expect(store.applyBriefEdit(base.id, 1, base.brief, 'update')).toMatchObject({
      ok: false,
      error: { code: 'revision_conflict' },
    });
    expect(store.getSnapshot()).toBe(before);
    expect(fixtureAgents[0]?.brief.name).toBe('Index tradeoffs');
  });
  it('requires a visible choice for a changed purpose and resets continuity on repurposing', () => {
    const store = createPreviewStore();
    const candidate = {
      ...base.brief,
      primary_objective: 'Prepare to explain indexes during interviews.',
    };
    expect(store.applyBriefEdit(base.id, 1, candidate, 'update').ok).toBe(false);
    const result = store.applyBriefEdit(base.id, 1, candidate, 'repurpose');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.memory_epoch).toBe(1);
    expect(store.getSnapshot().sessions).toHaveLength(1);
    expect(store.briefForSession(store.getSnapshot().sessions[0]!)?.primary_objective).toBe(
      base.brief.primary_objective,
    );
    expect(nextFocus(result.value, store.getSnapshot().sessions).source).toBe('brief');
  });
  it('creates a new agent without moving the original notes, history, or identity', () => {
    const store = createPreviewStore();
    store.saveNotes(base.id, 'Original notes');
    const result = store.applyBriefEdit(
      base.id,
      1,
      {
        ...base.brief,
        name: 'Index interviews',
        primary_objective: 'Explain indexes in interviews.',
      },
      'new_agent',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.id).not.toBe(base.id);
    expect(result.value.notes).toBe('');
    expect(store.getSnapshot().agents.find((agent) => agent.id === base.id)?.notes).toBe(
      'Original notes',
    );
    expect(store.getSnapshot().sessions[0]?.agent_id).toBe(base.id);
  });
  it('captures transcript choice at start and blocks conflicting interactions and edits', () => {
    const store = createPreviewStore();
    store.setTranscriptDefault(true);
    const result = start(store);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    store.setTranscriptDefault(false);
    expect(store.getSnapshot().activeSession?.save_transcript).toBe(true);
    expect(start(store)).toMatchObject({ ok: false, error: { code: 'interaction_busy' } });
    expect(store.applyBriefEdit(base.id, 1, base.brief, 'update')).toMatchObject({
      ok: false,
      error: { code: 'interaction_busy' },
    });
    expect(store.saveNotes(base.id, 'New notes').ok).toBe(false);
    store.pauseSession(result.value, true);
    expect(store.getSnapshot().activeSession?.status).toBe('paused');
    store.endSession(result.value);
    expect(
      store.applyBriefEdit(base.id, 1, { ...base.brief, name: 'Updated indexes' }, 'update').ok,
    ).toBe(true);
  });
  it('validates per-session rehearsal details and honors a transcript override', () => {
    const store = createPreviewStore();
    store.setTranscriptDefault(true);
    const rehearsal = {
      audience: 'Team leads',
      ai_role: 'Skeptical reviewer',
      position: 'Recommend indexing the foreign key.',
      event_date: '2026-11-24',
    };
    expect(
      store.beginSession({
        agent: base,
        intention: 'prepare',
        focus: 'An argument',
        minutes: 5,
        situation: '',
      }).ok,
    ).toBe(false);
    expect(
      store.beginSession({
        agent: base,
        intention: 'prepare',
        focus: 'An argument',
        minutes: 5,
        situation: 'A team meeting',
        scenarioDetails: { ...rehearsal, event_date: '2026-11-31' },
      }).ok,
    ).toBe(false);
    expect(
      store.beginSession({
        agent: base,
        intention: 'prepare',
        focus: 'An argument',
        minutes: 5,
        situation: 'A team meeting',
        scenarioDetails: rehearsal,
        saveTranscript: false,
      }).ok,
    ).toBe(true);
    expect(store.getSnapshot().activeSession).toMatchObject({
      save_transcript: false,
      scenario: { situation: 'A team meeting', ...rehearsal },
    });
    expect(store.getSnapshot().agents.find(({ id }) => id === base.id)?.brief).toEqual(base.brief);
  });
  it('excludes paused time and adds exactly one finished preview entry to history', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    try {
      const store = createPreviewStore();
      const result = start(store);
      if (!result.ok) throw new Error(result.error.message);
      now.mockReturnValue(6000);
      store.pauseSession(result.value, true);
      expect(store.getSnapshot().activeSession?.active_seconds).toBe(5);
      now.mockReturnValue(31_000);
      store.pauseSession(result.value, false);
      now.mockReturnValue(33_000);
      store.endSession(result.value);
      store.endSession(result.value);
      const entries = store.getSnapshot().sessions.filter(({ id }) => id === result.value);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ active_seconds: 7, status: 'completed', recap: null });
    } finally {
      now.mockRestore();
    }
  });
  it('resets component edits and settings without modifying authored fixtures', () => {
    const store = createPreviewStore();
    store.setTranscriptDefault(true);
    store.saveNotes(base.id, 'Temporary');
    store.applyBriefEdit(base.id, 1, { ...base.brief, name: 'Temporary title' }, 'update');
    store.reset();
    expect(store.getSnapshot().agents[0]?.brief.name).toBe('Index tradeoffs');
    expect(store.getSnapshot().agents[0]?.notes).toBe('');
    expect(store.getSnapshot().transcriptDefault).toBe(false);
  });
});
