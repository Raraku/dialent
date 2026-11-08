import { agentSchema, draftSummarySchema, sessionSchema } from '@/domain/contracts';

// Authored, synthetic examples only. No credentials or captured conversations.
export const fixtureAgents = [
  agentSchema.parse({
    id: 'agent-indexes',
    revision: 1,
    brief: {
      schema_version: 1,
      name: 'Index tradeoffs',
      knowledge_area: 'Database indexes',
      primary_objective: 'Explain database index tradeoffs to my backend team.',
      starting_point: null,
      scope: { include: ['Query patterns', 'Read and write tradeoffs'], exclude: [] },
      approach: { preferences: ['Use concrete query examples.'] },
      default_intention: 'build',
      scenario: null,
      first_conversation: {
        focus: 'Explore why an index helps one query and introduces a tradeoff.',
        opening_question: 'What is a query you would like to explain to your team?',
      },
    },
    notes: '',
    archived: false,
    memory_epoch: 0,
    last_discussed_at: '2026-11-06T09:00:00Z',
  }),
  agentSchema.parse({
    id: 'agent-remote-work',
    revision: 1,
    brief: {
      schema_version: 1,
      name: 'The case for remote work',
      knowledge_area: 'Remote work',
      primary_objective: 'Rehearse a case for remote work in a debate with colleagues.',
      starting_point: null,
      scope: { include: ['Arguments', 'Objections', 'Practical tradeoffs'], exclude: [] },
      approach: { preferences: ['Challenge my arguments and explain when I get stuck.'] },
      default_intention: 'prepare',
      scenario: {
        situation: 'A debate about remote work with colleagues.',
        audience: 'Colleagues',
        ai_role: 'A skeptical discussion partner',
        position: 'Make a case for remote work',
        event_date: null,
      },
      first_conversation: {
        focus: 'Build an opening argument and explore a likely objection.',
        opening_question: 'What is the strongest reason you want your colleagues to consider?',
      },
    },
    notes: '',
    archived: false,
    memory_epoch: 0,
    last_discussed_at: null,
  }),
];
export const fixtureDrafts = [
  draftSummarySchema.parse({
    id: 'draft-history',
    revision: 1,
    opening_goal: 'Discuss West African empires with friends.',
    updated_at: '2026-11-07T10:00:00Z',
  }),
];
export const fixtureSessions = [
  sessionSchema.parse({
    id: 'session-indexes',
    agent_id: 'agent-indexes',
    brief_revision: 1,
    memory_epoch: 0,
    intention: 'build',
    focus: 'Explain read and write tradeoffs with a query example.',
    scenario: null,
    target_minutes: 10,
    active_seconds: 482,
    status: 'completed',
    started_at: '2026-11-06T09:00:00Z',
    save_transcript: false,
    recap: {
      covered: ['A query example', 'Read and write tradeoffs'],
      takeaways: [
        'We explored how a query pattern can shape an index decision.',
        'The discussion considered the cost of maintaining an index as data changes.',
      ],
      revisit_questions: ['How would the tradeoff change for a write-heavy table?'],
      next_conversation: 'Explore the same query in a system with frequent writes.',
      coverage: 'complete',
      evidence_mode: 'validated_ephemeral',
    },
  }),
];
