import { describe, expect, it } from 'vitest';
import { nextFocus } from '@/domain/continuity';
import { fixtureAgents, fixtureSessions } from '@/fixtures/data';

const agent = fixtureAgents[0]!;
const session = fixtureSessions[0]!;
describe('returning conversation context', () => {
  it('uses an eligible recap from the same agent', () => {
    expect(nextFocus(agent, [session])).toMatchObject({
      source: 'recap',
      focus: session.recap!.next_conversation,
    });
  });
  it("never borrows another agent's recap even if it is newer", () => {
    const other = {
      ...session,
      agent_id: fixtureAgents[1]!.id,
      started_at: '2026-11-08T09:00:00Z',
    };
    expect(nextFocus(agent, [other])).toMatchObject({
      source: 'brief',
      focus: agent.brief.first_conversation.focus,
    });
  });
  it('does not reintroduce earlier recaps after a memory reset', () => {
    expect(nextFocus({ ...agent, memory_epoch: 1 }, [session]).source).toBe('brief');
  });
  it('falls back honestly when recap generation was unavailable', () => {
    expect(nextFocus(agent, [{ ...session, recap: null }])).toMatchObject({
      source: 'brief',
      label: "From your agent's purpose",
    });
  });
  it('preserves the partial-coverage label for interrupted recaps', () => {
    const interrupted = {
      ...session,
      status: 'interrupted' as const,
      recap: { ...session.recap!, coverage: 'partial' as const },
    };
    expect(nextFocus(agent, [interrupted]).label).toBe('From a partial conversation');
  });
  it('does not mutate history while selecting the latest eligible recap', () => {
    const older = { ...session, started_at: '2026-11-01T09:00:00Z' };
    const history = [older, session];
    nextFocus(agent, history);
    expect(history[0]).toBe(older);
  });
});
