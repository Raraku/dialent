import { describe, expect, it } from 'vitest';
import { describeBriefChanges } from '@/preview/edits';
import { fixtureAgents } from '@/fixtures/data';
import { generateAgentRevision } from '@/services/drafting/agent-revision';
import type { ModelRequest, TextGenerationPort } from '@/services/ports';

const accepted = fixtureAgents[0]!.brief;

function provider(reply: unknown) {
  const requests: ModelRequest[] = [];
  const adapter: TextGenerationPort = {
    async *stream(request) {
      requests.push(request);
      const meta = { request_id: request.request_id, generation: request.generation };
      yield {
        ...meta,
        sequence: 0,
        payload: {
          type: 'text.delta',
          text: typeof reply === 'string' ? reply : JSON.stringify(reply),
        },
      };
      yield { ...meta, sequence: 1, payload: { type: 'response.completed' } };
    },
  };
  return { adapter, requests };
}

describe('AI agent revision', () => {
  it('accepts valid revised brief JSON beyond the former response character cap', async () => {
    const reply = JSON.stringify(accepted, null, 2).replaceAll('\n', `\n${' '.repeat(500)}`);
    expect(reply.length).toBeGreaterThan(12_000);
    const result = await generateAgentRevision(
      provider(reply).adapter,
      accepted,
      'Keep the current brief.',
      1,
      new AbortController().signal,
    );
    expect(result).toEqual({ ok: true, value: accepted });
  });

  it('sends only the draft brief and requested change, with every changed field available for review', async () => {
    const proposal = {
      ...accepted,
      starting_point: 'Comfortable with simple queries.',
      scope: { include: ['Write-heavy systems'], exclude: ['Replication'] },
      scenario: {
        situation: 'Rehearse a team talk.',
        audience: 'Engineers',
        ai_role: 'Reviewer',
        position: null,
        event_date: null,
      },
    };
    const { adapter, requests } = provider(proposal);
    const result = await generateAgentRevision(
      adapter,
      accepted,
      'Help me rehearse the talk.',
      7,
      new AbortController().signal,
    );
    expect(result).toEqual({ ok: true, value: proposal });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ purpose: 'draft', generation: 7 });
    expect(JSON.parse(requests[0]!.messages[0]!.content)).toEqual({
      brief: accepted,
      requested_change: 'Help me rehearse the talk.',
    });
    expect(describeBriefChanges(accepted, proposal).map(({ label }) => label)).toEqual([
      'Starting point',
      'Topics to include',
      'Topics to leave out',
      'Preparation situation',
      'Audience',
      'Partner role',
    ]);
  });

  it('rejects unexpected fields and skips oversized requests', async () => {
    const { adapter, requests } = provider({ ...accepted, readiness_score: 5 });
    expect(
      await generateAgentRevision(
        adapter,
        accepted,
        'Use examples.',
        1,
        new AbortController().signal,
      ),
    ).toMatchObject({ ok: false, error: { code: 'invalid_response' } });
    expect(
      await generateAgentRevision(
        adapter,
        accepted,
        'X'.repeat(2001),
        1,
        new AbortController().signal,
      ),
    ).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
    expect(requests).toHaveLength(1);
  });
});
