// Split the wire bytes before decoding, so a UTF-8 character can span network chunks.
const maxBytes = 512 * 1024;

export class ResponseBodyError extends Error {}

export function parseResponseJson(text: string): unknown {
  if (!text.trim()) throw new ResponseBodyError('The response body was empty.');
  try {
    return JSON.parse(text);
  } catch {
    throw new ResponseBodyError('The response contained invalid JSON.');
  }
}

export async function* readSse(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let line: number[] = [];
  let data: string[] = [];
  let bytes = 0;
  let skipLf = false;
  function finishLine() {
    const text = decoder.decode(Uint8Array.from(line));
    line = [];
    if (text === '' && data.length) {
      const event = data.join('\n');
      data = [];
      return event;
    }
    if (text === 'data' || text.startsWith('data:')) {
      data.push(text === 'data' ? '' : text.slice(5).replace(/^ /, ''));
    }
  }
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done || signal.aborted) break;
      bytes += value.length;
      if (bytes > maxBytes) throw new ResponseBodyError('The response exceeded 512 KiB.');
      for (const byte of value) {
        if (skipLf) {
          skipLf = false;
          if (byte === 10) continue;
        }
        if (byte !== 10 && byte !== 13) {
          line.push(byte);
          continue;
        }
        skipLf = byte === 13;
        const event = finishLine();
        if (event !== undefined) yield event;
      }
    }
    // Some compatible endpoints close without the final blank line. Flush on
    // clean EOF only; conversation turns still require an explicit stop choice.
    if (!signal.aborted) {
      if (line.length) finishLine();
      if (data.length) yield data.join('\n');
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function readJson(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
): Promise<unknown> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > maxBytes) throw new ResponseBodyError('The response exceeded 512 KiB.');
      chunks.push(value);
    }
    if (signal.aborted) throw new Error('Aborted');
    const combined = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.length;
    }
    return parseResponseJson(new TextDecoder().decode(combined));
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
