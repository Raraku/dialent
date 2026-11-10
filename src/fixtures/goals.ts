import type { AgentBrief, Intention } from '@/domain/contracts';
import { historyGoal } from './data';

export const quickGoals = [
  {
    id: 'inflation',
    goal: 'Understand inflation for everyday conversations',
    area: 'Inflation',
    intention: 'build',
  },
  {
    id: 'databases',
    goal: 'Keep database fundamentals fresh',
    area: 'Database fundamentals',
    intention: 'refresh',
  },
  {
    id: 'debate',
    goal: 'Prepare to debate remote work',
    area: 'Remote work',
    intention: 'prepare',
  },
] as const;

const seededGoals: readonly { goal: string; area: string; intention: Intention }[] = [
  ...quickGoals,
  { goal: historyGoal, area: 'West African empires', intention: 'build' },
];

export const approachByIntention: Record<Intention, string> = {
  build: 'Explore examples and connections, explaining unfamiliar context.',
  refresh: 'Recall key ideas and revisit the parts that feel less familiar.',
  prepare: 'Rehearse your explanation and work through likely follow-up questions.',
};

export function suggestedDraft(goal: string): { area: string; intention: Intention } {
  const seed = seededGoals.find((item) => item.goal === goal);
  return seed ? { area: seed.area, intention: seed.intention } : { area: '', intention: 'build' };
}

export function makePreviewBrief(values: {
  goal: string;
  area: string;
  intention: Intention;
  approach: string;
}): AgentBrief {
  const area = values.area.trim();
  return {
    schema_version: 1,
    name: area.slice(0, 120),
    knowledge_area: area,
    primary_objective: values.goal.trim(),
    starting_point: null,
    scope: {
      include: values.goal === historyGoal ? ['Sahelian trade networks', 'Medieval Mali'] : [],
      exclude: [],
    },
    approach: { preferences: [values.approach.trim() || approachByIntention[values.intention]] },
    default_intention: values.intention,
    scenario: null,
    first_conversation: {
      focus: `Explore one concrete example from ${area.slice(0, 440)}.`,
      opening_question: 'What is one part of this topic you would like to talk through first?',
    },
  };
}
