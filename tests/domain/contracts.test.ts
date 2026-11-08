import { describe, expect, it } from 'vitest';
import { agentBriefSchema, endpointConfigSchema, recapSchema } from '@/domain/contracts';
import { fixtureAgents, fixtureSessions } from '@/fixtures/data';

const brief = fixtureAgents[0]!.brief;
describe('accepted configuration boundaries', () => {
  it('permits unspecified background and scenario while requiring area and purpose', () => {
    expect(agentBriefSchema.parse(brief).starting_point).toBeNull();
    expect(agentBriefSchema.safeParse({ ...brief, primary_objective: '  ' }).success).toBe(false);
    expect(agentBriefSchema.safeParse({ ...brief, knowledge_area: '' }).success).toBe(false);
  });
  it('rejects assessment fields rather than silently stripping them', () => {
    expect(agentBriefSchema.safeParse({ ...brief, mastery: 0.9 }).success).toBe(false);
    const recap = fixtureSessions[0]!.recap!;
    expect(recapSchema.safeParse({ ...recap, readiness_score: 90 }).success).toBe(false);
    expect(
      agentBriefSchema.safeParse({ ...brief, approach: { preferences: [], score_answers: true } })
        .success,
    ).toBe(false);
  });
  it('rejects oversized reference preferences without truncating user constraints', () => {
    const tooLong = 'a'.repeat(201);
    expect(
      agentBriefSchema.safeParse({ ...brief, scope: { include: [tooLong], exclude: [] } }).success,
    ).toBe(false);
  });
  it.each([
    'http://example.com/v1',
    'https://user:password@example.com/v1',
    'https://example.com/v1?key=secret',
    'https://example.com/v1#secret',
  ])('rejects unsafe endpoint metadata: %s', (base_url) => {
    expect(
      endpointConfigSchema.safeParse({
        revision: 1,
        base_url,
        model_id: 'fixture-model',
        credential_ref: null,
        validation_state: 'untested',
      }).success,
    ).toBe(false);
  });
  it('keeps endpoint metadata free of API keys', () => {
    const metadata = {
      revision: 1,
      base_url: 'https://api.openai.com/v1',
      model_id: 'fixture-model',
      credential_ref: 'endpoint-key',
      validation_state: 'untested',
    };
    expect(endpointConfigSchema.safeParse(metadata).success).toBe(true);
    expect(endpointConfigSchema.safeParse({ ...metadata, api_key: 'not-a-real-key' }).success).toBe(
      false,
    );
  });
});
