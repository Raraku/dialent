import { agentSchema, draftSummarySchema, sessionSchema } from '@/domain/contracts';

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

// Authored examples for the design walkthrough. These are never captured conversations.
export const fixtureAgents = [
  agentSchema.parse({
    id: 'agent-indexes',
    revision: 1,
    brief: {
      schema_version: 1,
      name: 'Index tradeoffs',
      knowledge_area: 'Relational database',
      primary_objective: 'Explain database index tradeoffs to my backend team.',
      starting_point: null,
      scope: {
        include: ['Query patterns', 'B-tree lookups', 'Write latency tradeoffs'],
        exclude: ['General web development', 'Frontend frameworks'],
      },
      approach: {
        preferences: [
          'Use concrete query examples, with explanations and follow-up questions when useful.',
        ],
      },
      default_intention: 'prepare',
      scenario: {
        situation:
          'Defend removing an unused composite index during a backend team architecture review.',
        audience: 'Backend team',
        ai_role: 'A skeptical teammate',
        position: null,
        event_date: null,
      },
      first_conversation: {
        focus: 'Explain a query and explore an index tradeoff.',
        opening_question: 'What is a query you would like to explain to your team?',
      },
    },
    notes: '',
    notes_revision: 1,
    archived: false,
    memory_epoch: 0,
    last_discussed_at: daysAgo(7),
  }),
  agentSchema.parse({
    id: 'agent-kubernetes',
    revision: 1,
    brief: {
      schema_version: 1,
      name: 'Kubernetes Architecture',
      knowledge_area: 'Systems architecture',
      primary_objective: 'Keep cluster setup and troubleshooting fresh.',
      starting_point: null,
      scope: { include: ['Control plane', 'etcd quorum', 'Cluster recovery'], exclude: [] },
      approach: {
        preferences: ['Use incident scenarios to recall how the components fit together.'],
      },
      default_intention: 'refresh',
      scenario: null,
      first_conversation: {
        focus: 'Cluster setup and troubleshooting split-brain etcd failures.',
        opening_question: 'What happens to an etcd cluster when it loses quorum?',
      },
    },
    notes: '',
    notes_revision: 1,
    archived: false,
    memory_epoch: 0,
    last_discussed_at: daysAgo(4),
  }),
  agentSchema.parse({
    id: 'agent-monetary-policy',
    revision: 1,
    brief: {
      schema_version: 1,
      name: 'Decentralized Monetary Policy',
      knowledge_area: 'Macroeconomics',
      primary_objective: 'Prepare to compare central bank policy with algorithmic stablecoins.',
      starting_point: null,
      scope: { include: ['Interest rates', 'Stablecoin mechanisms'], exclude: [] },
      approach: { preferences: ['Invite comparisons and ask for concrete examples.'] },
      default_intention: 'prepare',
      scenario: {
        situation: 'Explain competing approaches to monetary stability in a discussion group.',
        audience: 'Discussion group',
        ai_role: null,
        position: null,
        event_date: null,
      },
      first_conversation: {
        focus: 'Comparing central bank interest rate policies with algorithmic stablecoins.',
        opening_question:
          'How would you explain the difference in how each tries to keep prices stable?',
      },
    },
    notes: '',
    notes_revision: 1,
    archived: false,
    memory_epoch: 0,
    last_discussed_at: daysAgo(7),
  }),
];

export const historyGoal =
  "I'd like to discuss West African empires with friends and understand their trade networks.";
export const fixtureDrafts = [
  draftSummarySchema.parse({
    id: 'draft-history',
    revision: 1,
    opening_goal: historyGoal,
    updated_at: daysAgo(2 / 24),
  }),
];

export const fixtureSessions = [
  sessionSchema.parse({
    id: 'session-indexes',
    agent_id: 'agent-indexes',
    brief_revision: 1,
    memory_epoch: 0,
    intention: 'prepare',
    focus: 'Explain index write penalty on high-throughput inserts.',
    scenario: fixtureAgents[0]?.brief.scenario,
    target_minutes: 10,
    active_seconds: 512,
    status: 'completed',
    started_at: daysAgo(7),
    save_transcript: false,
    recap: {
      covered: [
        'Off-peak reporting queries versus daytime write overhead.',
        'B-tree write amplification on composite indexes during bursts of concurrent writes.',
        'Framing index removal as a measured change with a plan to monitor read latency.',
      ],
      takeaways: [
        'An infrequent report can benefit from an index even when write overhead makes it expensive to keep.',
        'Compare query plans and latency before and after a change, using representative traffic.',
      ],
      revisit_questions: [
        'How would you use pg_stat_user_indexes and pg_statio_user_indexes to check index usage and cache hits before making the change?',
      ],
      next_conversation: 'Refresh B-tree leaf node splits and write locks.',
      coverage: 'complete',
      evidence_mode: 'validated_ephemeral',
    },
  }),
];

export const indexDialogue = {
  user: 'Those queries only run off-peak, but maintaining the index slows writes all day.',
  partner:
    'When you propose removing that composite index, your team lead might ask about slower weekly report queries. How will you address that tradeoff?',
};
