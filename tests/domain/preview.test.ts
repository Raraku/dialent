import { describe, expect, it } from 'vitest';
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
  it('requires a situation for Prepare and honors a per-session transcript override', () => {
    const store = createPreviewStore();
    store.setTranscriptDefault(true);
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
        saveTranscript: false,
      }).ok,
    ).toBe(true);
    expect(store.getSnapshot().activeSession?.save_transcript).toBe(false);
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
