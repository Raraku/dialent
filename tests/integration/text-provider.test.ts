import { describe, expect, it } from 'vitest';
import { requestIdSchema, type EventEnvelope, type ModelEvent } from '@/domain/contracts';
import { FixtureTextProvider } from '@/fixtures/text-provider';
import type { ModelRequest } from '@/services/ports';

const request: ModelRequest = {
  request_id: requestIdSchema.parse('request-fixture'),
  generation: 2,
  purpose: 'conversation',
  instructions: 'Use synthetic content.',
  messages: [],
};
describe('normalized fixture transport', () => {
  it('emits ordered, request-scoped deltas and a terminal completion', async () => {
    const events: EventEnvelope<ModelEvent>[] = [];
    for await (const event of new FixtureTextProvider(['A ', 'question']).stream(
      request,
      new AbortController().signal,
    ))
      events.push(event);
    expect(events.map((event) => event.sequence)).toEqual([0, 1, 2]);
    expect(
      events.every((event) => event.request_id === request.request_id && event.generation === 2),
    ).toBe(true);
    expect(events.at(-1)?.payload.type).toBe('response.completed');
  });
  it('does not complete a cancelled response or emit later chunks', async () => {
    const controller = new AbortController();
    const events: EventEnvelope<ModelEvent>[] = [];
    for await (const event of new FixtureTextProvider(['first', 'unheard']).stream(
      request,
      controller.signal,
    )) {
      events.push(event);
      controller.abort();
    }
    expect(events).toHaveLength(1);
    expect(events[0]?.payload).toEqual({ type: 'text.delta', text: 'first' });
  });
  it('emits nothing if already cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    const events = [];
    for await (const event of new FixtureTextProvider(['unused']).stream(
      request,
      controller.signal,
    ))
      events.push(event);
    expect(events).toEqual([]);
  });
});
