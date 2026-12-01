import type { PracticeVisual } from '@/domain/practice-visual';

export const fixturePracticeVisuals: Partial<Record<string, PracticeVisual>> = {
  'agent-indexes': {
    kind: 'bar',
    title: 'Write latency with and without the index',
    description: 'In this example, keeping the index adds two milliseconds to a write.',
    xLabel: 'Write latency (ms)',
    yLabel: 'Configuration',
    illustrative: true,
    bars: [
      { label: 'No index', value: 4 },
      { label: 'With index', value: 6 },
    ],
  },
  'agent-kubernetes': {
    kind: 'sketch',
    title: 'Quorum with one member offline',
    description:
      'Members A and B can reach each other. Member C is offline. The two reachable members still form a majority of the three-member cluster.',
    shapes: [
      { type: 'box', at: [17, 44], width: 23, height: 27, label: 'A', emphasis: true },
      { type: 'box', at: [50, 44], width: 23, height: 27, label: 'B', emphasis: true },
      { type: 'oval', at: [83, 44], width: 22, height: 27, label: 'C' },
      {
        type: 'stroke',
        points: [
          [29, 44],
          [38, 44],
        ],
        emphasis: true,
      },
      { type: 'label', at: [33, 72], text: 'Quorum', emphasis: true },
      { type: 'label', at: [83, 72], text: 'Offline' },
    ],
  },
  'agent-monetary-policy': {
    kind: 'line',
    title: 'Inflation approaching a 2% target',
    description:
      'This example shows inflation falling from five percent to two percent over five months.',
    xLabel: 'Month',
    yLabel: 'Inflation (%)',
    illustrative: true,
    points: [
      { x: 1, y: 5 },
      { x: 2, y: 4.1 },
      { x: 3, y: 3.2 },
      { x: 4, y: 2.4 },
      { x: 5, y: 2 },
    ],
  },
};
