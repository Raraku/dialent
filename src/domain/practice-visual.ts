import { z } from 'zod';

const coordinate = z.number().min(0).max(100);
const point = z.tuple([coordinate, coordinate]);
const label = z.string().trim().min(1).max(40);
const chartValue = z
  .number()
  .min(-1e12)
  .max(1e12)
  .refine((value) => value === 0 || Math.abs(value) >= 1e-9);
const heading = {
  title: z.string().trim().min(1).max(70),
  description: z.string().trim().min(1).max(260),
};
const emphasis = { emphasis: z.boolean().optional() };
const shape = z.discriminatedUnion('type', [
  z
    .strictObject({
      type: z.enum(['box', 'oval']),
      at: point,
      width: coordinate.min(8),
      height: coordinate.min(8),
      label: label.optional(),
      ...emphasis,
    })
    .refine(
      ({ at: [x, y], width, height }) =>
        x - width / 2 >= 0 && x + width / 2 <= 100 && y - height / 2 >= 0 && y + height / 2 <= 100,
    ),
  z
    .strictObject({
      type: z.enum(['arrow', 'stroke']),
      points: z.array(point).min(2).max(16),
      ...emphasis,
    })
    .refine(({ points }) =>
      points.slice(1).every(([x, y], index) => {
        const [previousX, previousY] = points[index]!;
        return x !== previousX || y !== previousY;
      }),
    ),
  z.strictObject({ type: z.literal('label'), at: point, text: label, ...emphasis }),
]);
const axes = {
  xLabel: label,
  yLabel: label,
  illustrative: z.boolean(),
};

export const practiceVisualSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('sketch'),
    ...heading,
    shapes: z.array(shape).min(1).max(14),
  }),
  z
    .strictObject({
      kind: z.literal('bar'),
      ...heading,
      ...axes,
      bars: z
        .array(z.strictObject({ label, value: chartValue, ...emphasis }))
        .min(1)
        .max(7),
    })
    .refine(({ bars }) => new Set(bars.map((bar) => bar.label)).size === bars.length),
  z
    .strictObject({
      kind: z.literal('line'),
      ...heading,
      ...axes,
      points: z
        .array(z.strictObject({ x: chartValue, y: chartValue, ...emphasis }))
        .min(2)
        .max(24),
    })
    .refine(({ points }) => points.slice(1).every((point, index) => point.x > points[index]!.x)),
]);

export type PracticeVisual = z.infer<typeof practiceVisualSchema>;
