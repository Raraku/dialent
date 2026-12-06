import { describe, expect, it, vi } from 'vitest';
import type { PracticeTurn, Session } from '@/domain/contracts';
import { nextFocus } from '@/domain/continuity';
import { createAppStore, emptySnapshot } from '@/preview/model';
import type { TextGenerationPort } from '@/services/ports';
import { cancelForeground, reserveForeground } from '@/services/foreground';
import { generateRecap, selectRecapSource, validateRecapReply } from '@/services/recaps/generate';
import { createRecapJobs, recapSourceLifetimeMs } from '@/services/recaps/jobs';

const turns: PracticeTurn[] = [
  {
    sequence: 1,
    role: 'assistant',
    text: 'Cooling lava can produce solid basalt.',
    delivery: 'spoken',
  },
  {
    sequence: 2,
    role: 'user',
    text: 'I associate basalt formation with volcanic eruptions.',
    delivery: 'final',
  },
];
const response = {
  covered: [{ text: 'Volcanic origins of basalt', turns: [1, 2] }],
  takeaways: [
    { text: 'The role of cooling in solidification', turns: [1], role: 'assistant' },
    { text: 'Connection between eruptive activity and igneous rocks', turns: [2], role: 'user' },
  ],
  revisit_questions: ['What affects the size of crystals in basalt?'],
  next_conversation: 'Compare basalt and granite formation.',
  expression_suggestion: { text: 'Eruptions supply lava that hardens into rock.', turn: 2 },
};

function library(saveTranscript = false) {
  const store = createAppStore(emptySnapshot());
  const draft = store.saveGoal('Explain how different rocks form.', '', undefined, {
    area: 'Geology',
    intention: 'refresh',
    approach: 'Use examples.',
  });
  if (!draft.ok) throw new Error(draft.error.message);
  const agent = store.publishDraft(draft.value.id, draft.value.revision);
  if (!agent.ok) throw new Error(agent.error.message);
  const started = store.beginSession({
    agent: agent.value,
    intention: 'refresh',
    focus: 'Basalt',
    minutes: 5,
    situation: '',
    saveTranscript,
    connection: { destination: 'https://fixture.invalid/v1/chat/completions', modelId: 'fixture' },
  });
  if (!started.ok) throw new Error(started.error.message);
  for (const item of turns) {
    const recorded = store.recordPracticeTurn(started.value, item);
    if (!recorded.ok) throw new Error(recorded.error.message);
  }
  const ended = store.endSession(started.value);
  if (!ended.ok) throw new Error(ended.error.message);
  return {
    store,
    id: started.value,
    session: () => store.getSnapshot().sessions[0]!,
    agent: agent.value,
  };
}

function providerFixture(...values: unknown[]) {
  const instructions: string[] = [];
  const provider: TextGenerationPort = {
    async *stream(request) {
      const frame = { request_id: request.request_id, generation: request.generation };
      const reply = values[instructions.length];
      instructions.push(request.instructions);
      yield {
        ...frame,
        sequence: 0,
        payload: {
          type: 'text.delta',
          text: typeof reply === 'string' ? reply : JSON.stringify(reply),
        },
      };
      yield { ...frame, sequence: 1, payload: { type: 'response.completed' } };
    },
  };
  return { provider, instructions, count: () => instructions.length };
}

describe('practice recaps', () => {
  it('accepts valid recap JSON beyond the former response character cap', async () => {
    const { session } = library(true);
    const reply = JSON.stringify(response, null, 2).replaceAll('\n', `\n${' '.repeat(500)}`);
    expect(reply.length).toBeGreaterThan(7000);
    const fixture = providerFixture(reply);
    const result = await generateRecap(
      fixture.provider,
      session(),
      selectRecapSource(session(), turns)!,
      new AbortController().signal,
    );
    expect(result).toMatchObject({
      ok: true,
      value: { next_conversation: response.next_conversation },
    });
    expect(fixture.count()).toBe(1);
  });

  it.each(['transcript removal', 'session deletion', 'memory reset'] as const)(
    'cancels a recap waiting for its provider after %s',
    async (change) => {
      const { store, id, session, agent } = library(true);
      let complete!: (value: { ok: true; value: TextGenerationPort }) => void;
      const pending = new Promise<{ ok: true; value: TextGenerationPort }>((resolve) => {
        complete = resolve;
      });
      const fixture = providerFixture(response);
      const jobs = createRecapJobs({
        store,
        isForeground: () => true,
        resolveProvider: () => pending,
      });
      const request = jobs.run(id);
      expect(session().recap_status).toBe('pending');
      const removal =
        change === 'transcript removal'
          ? store.deleteTranscript(id)
          : change === 'session deletion'
            ? store.deleteSession(id)
            : store.resetMemory(agent.id, agent.memory_epoch);
      expect(removal.ok).toBe(true);
      const released = reserveForeground();
      expect(released).not.toBeNull();
      released?.();
      complete({ ok: true, value: fixture.provider });
      expect(await request).toMatchObject({ ok: false, error: { code: 'cancelled' } });
      expect(fixture.count()).toBe(0);
      if (change === 'memory reset') expect(session().recap_status).toBe('failed_retryable');
      expect(store.getSnapshot().sessions.every(({ recap }) => recap === null)).toBe(true);
    },
  );

  it('saves transcript-off recaps whose wording overlaps with the source', async () => {
    const { store, id, session, agent } = library();
    const coverage =
      'We discussed how cooling lava can produce solid basalt from volcanic material.';
    const fixture = providerFixture({ ...response, covered: [{ text: coverage, turns: [1] }] });
    const jobs = createRecapJobs({
      store,
      isForeground: () => true,
      resolveProvider: async () => ({ ok: true, value: fixture.provider }),
    });
    expect(jobs.state(session())).toBe('unavailable_source_lost');
    jobs.offerSource(id, turns);
    expect(jobs.state(session())).toBe('failed_retryable');
    expect(await jobs.run(id)).toEqual({ ok: true, value: undefined });
    expect(fixture.count()).toBe(1);
    expect(session().recap).toMatchObject({
      covered: [coverage],
      coverage: 'complete',
      evidence_mode: 'validated_ephemeral',
      takeaway_roles: ['assistant', 'user'],
      expression_suggestion: { text: response.expression_suggestion.text },
    });
    expect(session().recap?.source_turn_sequences).toBeUndefined();
    expect(session().recap?.takeaway_sources).toBeUndefined();
    expect(session().recap?.expression_suggestion?.turn_sequence).toBeUndefined();
    expect(JSON.stringify(store.getSnapshot())).not.toContain(turns[1]!.text);
    expect(nextFocus(agent, store.getSnapshot().sessions).focus).toBe(response.next_conversation);
    expect(await jobs.run(id)).toEqual({ ok: true, value: undefined });
    expect(fixture.count()).toBe(1);
  });

  it('requires matching turn IDs and roles and attempts one repair after an invalid reply', async () => {
    const { session } = library(true);
    const incomplete: Session = { ...session(), source_partial: true };
    const source = selectRecapSource(incomplete, turns)!;
    const invalid = { ...response, takeaways: [{ ...response.takeaways[0]!, turns: [2] }] };
    expect(validateRecapReply(invalid, incomplete, source).ok).toBe(false);
    expect(
      validateRecapReply(
        {
          ...response,
          expression_suggestion: { ...response.expression_suggestion, turn: 99 },
        },
        incomplete,
        source,
      ).ok,
    ).toBe(false);
    expect(validateRecapReply({ ...response, score: 100 }, incomplete, source).ok).toBe(false);
    expect(
      validateRecapReply(
        {
          ...response,
          covered: [{ text: 'The user said “an invented quotation.”', turns: [2] }],
        },
        incomplete,
        source,
      ).ok,
    ).toBe(false);
    const fixture = providerFixture(invalid, response);
    const result = await generateRecap(
      fixture.provider,
      incomplete,
      source,
      new AbortController().signal,
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        coverage: 'partial',
        evidence_mode: 'retained_turns',
        source_turn_sequences: [1, 2],
        takeaway_sources: [[1], [2]],
        expression_suggestion: { turn_sequence: 2 },
      },
    });
    expect(fixture.count()).toBe(2);
  });

  it.each([false, true])(
    'saves a valid recap when its optional phrasing tip contains a quote (transcript saving: %s)',
    async (saveTranscript) => {
      const { session } = library(saveTranscript);
      const fixture = providerFixture({
        ...response,
        expression_suggestion: {
          text: "State your pick directly, without repeating the phrase 'I think' before it.",
          turn: 2,
        },
      });
      const result = await generateRecap(
        fixture.provider,
        session(),
        selectRecapSource(session(), turns)!,
        new AbortController().signal,
      );

      expect(result).toMatchObject({
        ok: true,
        value: { next_conversation: response.next_conversation },
      });
      expect(result).not.toHaveProperty('value.expression_suggestion');
      expect(fixture.count()).toBe(1);
    },
  );

  it('rejects user evaluations and direct quotes with transcript saving off', () => {
    const { session } = library();
    const source = selectRecapSource(session(), turns)!;
    for (const text of [
      `“${turns[1]!.text}”`,
      'You clearly mastered rock formation.',
      'Your score: 90/100.',
      'Readiness rating: 90%.',
    ]) {
      expect(
        validateRecapReply({ ...response, covered: [{ text, turns: [2] }] }, session(), source).ok,
      ).toBe(false);
    }
  });

  it('explains a rejected automatic recap and gives the model the reason on repair', async () => {
    const { store, id, session } = library();
    const invalid = { ...response, covered: [{ text: `“${turns[1]!.text}”`, turns: [2] }] };
    const fixture = providerFixture(invalid, invalid, response);
    const jobs = createRecapJobs({
      store,
      isForeground: () => true,
      resolveProvider: async () => ({ ok: true, value: fixture.provider }),
    });
    jobs.offerSource(id, turns);

    const failure = await jobs.run(id);
    if (failure.ok) throw new Error('The recap should have rejected the quote.');
    expect(failure.error).toEqual({
      code: 'invalid_response',
      message: 'The model included a direct quote in the recap.',
    });
    expect(fixture.instructions[1]).toContain(failure.error.message);
    expect(fixture.instructions[1]).not.toContain(turns[1]!.text);
    expect(session().recap_status).toBe('failed_retryable');
    expect(jobs.failureMessage(id)).toBe(failure.error.message);

    expect(await jobs.run(id)).toEqual({ ok: true, value: undefined });
    expect(jobs.failureMessage(id)).toBeUndefined();
    expect(session().recap_status).toBe('ready');
  });

  it('cancels in-flight work and expires ephemeral source at the wall-clock deadline', async () => {
    vi.useFakeTimers();
    try {
      const { store, id, session } = library();
      let complete!: (value: { ok: true; value: TextGenerationPort }) => void;
      const pending = new Promise<{ ok: true; value: TextGenerationPort }>((resolve) => {
        complete = resolve;
      });
      const fixture = providerFixture(response);
      const jobs = createRecapJobs({
        store,
        isForeground: () => true,
        resolveProvider: () => pending,
      });
      jobs.offerSource(id, turns);
      const request = jobs.run(id);
      expect(jobs.state(session())).toBe('pending');
      expect(reserveForeground()).toBeNull();
      await cancelForeground();
      expect(jobs.state(session())).toBe('failed_retryable');
      const released = reserveForeground();
      expect(released).not.toBeNull();
      released?.();
      vi.advanceTimersByTime(recapSourceLifetimeMs);
      expect(jobs.state(session())).toBe('unavailable_source_lost');
      complete({ ok: true, value: fixture.provider });
      expect(await request).toMatchObject({ ok: false, error: { code: 'cancelled' } });
      expect(fixture.count()).toBe(0);
      expect(await jobs.run(id)).toMatchObject({ ok: false, error: { code: 'source_lost' } });
    } finally {
      vi.useRealTimers();
    }
  });

  it('reconciles ephemeral expiry after suspension without waiting for a delayed timer', () => {
    vi.useFakeTimers();
    try {
      const { store, id, session } = library();
      const endedAt = Date.parse(session().ended_at!);
      const fixture = providerFixture(response);
      const jobs = createRecapJobs({
        store,
        isForeground: () => true,
        resolveProvider: async () => ({ ok: true, value: fixture.provider }),
      });
      vi.setSystemTime(endedAt + 60_000);
      jobs.offerSource(id, turns);
      expect(session().recap_status).toBe('failed_retryable');
      vi.setSystemTime(endedAt + recapSourceLifetimeMs);
      jobs.expireSources();
      expect(session().recap_status).toBe('unavailable_source_lost');
      jobs.offerSource(id, turns);
      expect(session().recap_status).toBe('unavailable_source_lost');
      expect(fixture.count()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
