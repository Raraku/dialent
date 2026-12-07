import { describe, expect, it } from 'vitest';
import { fixturePracticeVisuals } from '@/fixtures/practice-visuals';
import { readVisualReply } from '@/services/practice/visual-reply';

const narration = 'The two sides show the tradeoff.';
const open = '```practice-visual';
const close = '```';
const block = (value: unknown) => `${narration}\n\n${open}\n${JSON.stringify(value)}\n${close}`;

describe('Practice visual replies', () => {
  it.each(Object.values(fixturePracticeVisuals).filter((visual) => visual !== undefined))(
    'validates $kind and keeps its data separate from narration',
    (visual) => {
      expect(readVisualReply(block(visual))).toEqual({ text: narration, visual });
    },
  );

  it('reads a recognized visual in a JSON fence and preserves narration around it', () => {
    const visual = fixturePracticeVisuals['agent-indexes'];
    const trailing = 'The difference is larger for the slower query.';
    expect(readVisualReply(`${block(visual).replace(open, '```json')}\n\n${trailing}`)).toEqual({
      text: `${narration}\n\n${trailing}`,
      visual,
    });
    const ordinary = `${narration}\n\n\`\`\`json\n{"status":"ok"}\n\`\`\``;
    expect(readVisualReply(ordinary)).toEqual({ text: ordinary });
  });

  it('preserves regular speech and keeps incomplete or invalid visual data out of playback', () => {
    expect(readVisualReply(narration)).toEqual({ text: narration });
    expect(readVisualReply(`${narration}\n${open}\n{"kind":"sketch"`)).toEqual({ text: narration });
    expect(readVisualReply(`${narration}\n${open}\n{oops}\n${close}`)).toEqual({ text: narration });
    expect(readVisualReply(block({ kind: 'html', html: '<script />' }))).toEqual({
      text: narration,
    });
    expect(
      readVisualReply(
        block({
          ...fixturePracticeVisuals['agent-monetary-policy'],
          points: [
            { x: 1, y: 2 },
            { x: 1, y: 3 },
          ],
        }),
      ),
    ).toEqual({ text: narration });
    expect(
      readVisualReply(
        block({
          ...fixturePracticeVisuals['agent-indexes'],
          bars: [
            { label: 'Same', value: 2 },
            { label: 'Same', value: 3 },
          ],
        }),
      ),
    ).toEqual({ text: narration });
    expect(
      readVisualReply(
        block({
          ...fixturePracticeVisuals['agent-kubernetes'],
          shapes: [{ type: 'box', at: [5, 10], width: 20, height: 10 }],
        }),
      ),
    ).toEqual({ text: narration });
  });
});
