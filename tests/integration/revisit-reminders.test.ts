import { describe, expect, it, vi } from 'vitest';
import { revisitAt, revisitDue } from '@/domain/revisit';
import { fixtureAgents } from '@/fixtures/data';
import { createReminderScheduler, reminderAgent } from '@/services/reminders/scheduler';
import type { ReminderOccurrence, ReminderPermission } from '@/services/reminders/scheduler';

describe('revisit dates', () => {
  it.each([
    ['2026-03-07T12:00:00Z', '02:30', '2026-03-08T07:00:00.000Z'],
    ['2026-10-31T12:00:00Z', '01:30', '2026-11-01T05:30:00.000Z'],
    ['2026-03-07T12:00:00Z', '18:30', '2026-03-08T22:30:00.000Z'],
  ])('resolves one New York calendar day after %s at %s', (anchor, time, expected) => {
    const due = revisitAt(Date.parse(anchor), 1, time, 'America/New_York');
    expect(new Date(due).toISOString()).toBe(expected);
  });

  it('uses the chosen zone to determine the anchor day', () => {
    const due = revisitAt(Date.parse('2026-11-10T03:00:00Z'), 1, '18:00', 'America/Los_Angeles');
    expect(new Date(due).toISOString()).toBe('2026-11-11T02:00:00.000Z');
  });
});

describe('local revisit scheduling', () => {
  it('keeps one occurrence across reconciliations, avoids catch-up, and discards stale taps', async () => {
    const agent = { ...fixtureAgents[0]!, last_discussed_at: '2026-11-08T19:00:00Z' };
    const schedule = {
      enabled: true,
      notify: true,
      cadenceDays: 7,
      localTime: '18:00',
      timeZone: 'UTC',
      enabledAt: '2026-11-09T12:00:00Z',
      snoozedUntil: null,
      revision: 1,
    };
    const state = { agents: [agent], revisitSchedules: { [agent.id]: schedule } };
    const pending = new Set(['unrelated']);
    const presented = new Set<string>();
    let permission: ReminderPermission = 'denied';
    let now = Date.parse('2026-11-09T12:00:00Z');
    const post = vi.fn(async ({ id }: ReminderOccurrence) => {
      pending.add(id);
    });
    const reconcile = createReminderScheduler(
      {
        permission: async () => permission,
        pending: async () => [...pending],
        presented: async () => [...presented],
        schedule: post,
        cancel: async (id) => {
          pending.delete(id);
        },
        dismiss: async (id) => {
          presented.delete(id);
        },
      },
      () => state,
      () => true,
      () => now,
    );

    await reconcile();
    expect(revisitDue(agent, schedule)).toBe(Date.parse('2026-11-15T18:00:00Z'));
    expect(post).not.toHaveBeenCalled();
    permission = 'allowed';
    await Promise.all([reconcile(), reconcile(), reconcile()]);
    expect(post).toHaveBeenCalledTimes(1);
    const first = post.mock.calls[0]![0].id;
    expect(reminderAgent(state, first)).toBe(agent.id);

    pending.delete(first);
    presented.add(first);
    now = Date.parse('2026-11-16T18:00:00Z');
    await reconcile();
    expect(post).toHaveBeenCalledTimes(1);
    expect(presented.has(first)).toBe(true);
    schedule.cadenceDays = 14;
    schedule.revision++;
    await reconcile();
    expect(post).toHaveBeenCalledTimes(2);
    const second = post.mock.calls[1]![0].id;
    expect([...pending]).toEqual(['unrelated', second]);
    expect(presented.size).toBe(0);
    expect(reminderAgent(state, first)).toBeNull();

    agent.archived = true;
    await reconcile();
    expect([...pending]).toEqual(['unrelated']);
    expect(reminderAgent(state, second)).toBeNull();
  });
});
