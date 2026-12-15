import type { Agent, AgentBrief } from '@/domain/contracts';
import { planFromAgent, type Path, type PathChange, type PathPlan } from '@/domain/paths';

export const fourierPath: PathPlan = {
  name: 'Fourier transforms',
  area: 'Mathematics',
  objective: 'Understand what a Fourier transform does, well enough to explain it.',
  modules: [
    {
      name: 'Integration, refreshed',
      objective: 'Refresh how an integral measures signed area.',
      focus: 'See why area below an axis counts negatively.',
      opening_question: 'How would you describe an integral to someone looking at a graph?',
      intention: 'refresh',
      minutes: 10,
      situation: null,
      optional: true,
    },
    {
      name: 'Integrals of sine and cosine',
      objective: 'Why they cancel over a full period',
      focus: 'Explain how a sine wave adds up to zero over a full period.',
      opening_question: 'Where do the positive and negative areas appear in one cycle of sine?',
      intention: 'build',
      minutes: 10,
      situation: null,
      optional: false,
    },
    {
      name: 'Complex exponentials',
      objective: 'See Euler’s formula as something turning in a circle.',
      focus: 'Why multiplying by i turns a point a quarter circle.',
      opening_question: 'What happens on the complex plane when you multiply 1 by i?',
      intention: 'build',
      minutes: 15,
      situation: null,
      optional: false,
    },
    {
      name: 'Fourier series',
      objective: 'Building a periodic wave out of sines',
      focus: 'Connect the harmonics of a simple wave to its shape.',
      opening_question: 'What changes when a second sine wave is added to the first?',
      intention: 'build',
      minutes: 15,
      situation: null,
      optional: false,
    },
    {
      name: 'The Fourier transform',
      objective: 'From a series to a continuous spectrum',
      focus: 'Explain how a spectrum changes as the period grows.',
      opening_question:
        'What do you expect to happen to the spacing of the harmonics as a period doubles?',
      intention: 'build',
      minutes: 15,
      situation: null,
      optional: false,
    },
    {
      name: 'Time and frequency',
      objective: 'Reading one signal two ways',
      focus: 'Read a pulse and its spectrum side by side.',
      opening_question: 'What can you see in a frequency plot that is hard to see in a time plot?',
      intention: 'build',
      minutes: 15,
      situation: null,
      optional: false,
    },
  ],
};

export function previewPathChanges(
  path: Path,
  agents: readonly Agent[],
  request: string,
): PathChange[] {
  if (path.name !== fourierPath.name || !/\b(?:eq|equaliz\w*|equalis\w*)\b/i.test(request))
    return [];
  const find = (name: string) =>
    path.modules.find(({ agentId }) =>
      agents.some((agent) => agent.id === agentId && agent.brief.name === name && !agent.archived),
    );
  const complex = find('Complex exponentials');
  const time = find('Time and frequency');
  return [
    ...(complex?.status === 'pending' && /complex/i.test(request)
      ? [{ kind: 'status', agentId: complex.agentId, status: 'skipped' } as const]
      : []),
    ...(time
      ? [
          {
            kind: 'reword',
            agentId: time.agentId,
            objective: 'Hearing a song as frequencies',
            focus: 'Read a song’s waveform beside its spectrum.',
          } as const,
        ]
      : []),
    ...(!find('What an EQ is actually doing')
      ? [
          {
            kind: 'add',
            module: {
              name: 'What an EQ is actually doing',
              objective: 'Explain what boosting or cutting a frequency range does to a mix.',
              focus: 'Connect an EQ curve to changes you can hear.',
              opening_question:
                'How would you explain what happens when you turn down the low frequencies in a song?',
              intention: 'prepare',
              situation: 'Explain it to a friend who mixes.',
              minutes: 10,
              optional: false,
            },
          } as const,
        ]
      : []),
  ];
}

export function previewAgentPath(brief: AgentBrief) {
  const name = brief.name.toLowerCase();
  return planFromAgent(brief, [
    {
      name:
        name === 'work through an example'
          ? 'Explore a concrete example'
          : 'Work through an example',
      objective: 'Connect the first discussion to a concrete example.',
      focus: 'Work through one case and explain how the main idea applies.',
      opening_question: 'What stands out about this example?',
      intention: 'build',
      minutes: 10,
      situation: null,
      optional: false,
    },
    {
      name: name === 'review and apply' ? 'Try a fresh example' : 'Review and apply',
      objective: 'Bring the main ideas together and apply them to a new case.',
      focus: 'Compare what carries over to a new example and what changes.',
      opening_question: 'Which idea would you use first in this case?',
      intention: 'refresh',
      minutes: 5,
      situation: null,
      optional: true,
    },
  ]);
}
