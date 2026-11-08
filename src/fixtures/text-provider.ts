import type { EventEnvelope, ModelEvent } from '@/domain/contracts';
import type { ModelRequest, TextGenerationPort } from '@/services/ports';

/** An adapter fixture for contract checks; never uses the network. */
export class FixtureTextProvider implements TextGenerationPort {
  constructor(private readonly chunks: readonly string[]) {}

  async *stream(request: ModelRequest, signal: AbortSignal) {
    let sequence = 0;
    for (const text of this.chunks) {
      if (signal.aborted) return;
      const event: EventEnvelope<ModelEvent> = {
        request_id: request.request_id,
        generation: request.generation,
        sequence: sequence++,
        payload: { type: 'text.delta', text },
      };
      yield event;
    }
    if (signal.aborted) return;
    yield {
      request_id: request.request_id,
      generation: request.generation,
      sequence,
      payload: { type: 'response.completed' as const },
    };
  }
}
