import { z } from 'zod';
import {
  maxWebContextSelection,
  webContextBlockLimit,
  webContextBlockSchema,
  type WebContextBlock,
} from '@/domain/contracts';

export const maxWebContextCandidates = 8;
export const importWebContextTool = {
  type: 'function',
  function: {
    name: 'import_web_context',
    description: 'Select existing source blocks to save by ID.',
    parameters: {
      type: 'object',
      properties: {
        block_ids: {
          type: 'array',
          items: { type: 'integer' },
          minItems: 1,
          maxItems: maxWebContextSelection,
        },
      },
      required: ['block_ids'],
      additionalProperties: false,
    },
  },
} as const;

const importCall = z.tuple([
  z.object({
    type: z.literal('function'),
    function: z.object({
      name: z.literal(importWebContextTool.function.name),
      arguments: z.string().max(512),
    }),
  }),
]);
const blockSelection = z.strictObject({
  block_ids: z
    .array(z.number().int().min(1).max(maxWebContextCandidates))
    .min(1)
    .max(maxWebContextSelection),
});

export function selectedWebBlocks(calls: unknown, blocks: readonly WebContextBlock[]) {
  const source = importCall.safeParse(calls);
  if (!source.success) return;
  try {
    const parsed = blockSelection.safeParse(JSON.parse(source.data[0].function.arguments));
    if (!parsed.success) return;
    const ids = new Set(parsed.data.block_ids);
    if (ids.size !== parsed.data.block_ids.length) return;
    const selected = [...ids].flatMap((id) => blocks[id - 1] ?? []);
    if (selected.length === ids.size) return selected;
  } catch {
    // Invalid arguments cannot select source material.
  }
}

type Source = { url: string; title: string; description: string; markdown?: string };

function blocksForSource(source: Source) {
  const blocks: WebContextBlock[] = [];
  let heading: string | undefined;
  for (const part of (source.markdown || source.description).split(
    /\r?\n\s*\r?\n|\[\.\.\.\]|\r?\n(?=#{1,6}\s)/u,
  )) {
    let content = part.trim();
    const header = /^#{1,6}\s+([^\r\n]+)(?:\r?\n|$)/u.exec(content);
    if (header) {
      heading = header[1]?.trim().slice(0, 160);
      content = content.slice(header[0].length).trim();
    }
    while (content && blocks.length < maxWebContextCandidates) {
      let size = Math.min(content.length, webContextBlockLimit);
      if (size < content.length) {
        const boundary = content.lastIndexOf(' ', size);
        if (boundary > size / 2) size = boundary;
        else if (/[\uD800-\uDBFF]/u.test(content[size - 1]!)) size--;
      }
      const block = webContextBlockSchema.safeParse({
        text: content.slice(0, size),
        web_source: {
          url: source.url,
          title: source.title.trim().slice(0, 180) || source.url.slice(0, 180),
          ...(heading ? { heading } : {}),
        },
      });
      if (block.success) blocks.push(block.data);
      content = content.slice(size).trimStart();
    }
    if (blocks.length >= maxWebContextCandidates) break;
  }
  return blocks;
}

export function webContextBlocks(sources: readonly Source[]) {
  // Interleave sources so a long first page cannot consume the whole selection budget.
  const pages = sources.slice(0, 3).map(blocksForSource);
  const blocks: WebContextBlock[] = [];
  for (let index = 0; index < maxWebContextCandidates; index++) {
    for (const page of pages) {
      const block = page[index];
      if (block) blocks.push(block);
    }
    if (blocks.length >= maxWebContextCandidates) break;
  }
  return blocks.slice(0, maxWebContextCandidates);
}

const citation = z.object({
  type: z.literal('url_citation'),
  url_citation: z.object({ url: z.string(), title: z.string().nullish(), content: z.string() }),
});

export function openRouterCitationBlocks(annotations: readonly unknown[]) {
  const sources = new Map<string, Source>();
  for (const value of annotations) {
    const parsed = citation.safeParse(value);
    if (!parsed.success) continue;
    const { url, title, content } = parsed.data.url_citation;
    if (!content.trim()) continue;
    const existing = sources.get(url);
    if (!existing || existing.description.length < content.length)
      sources.set(url, { url, title: title ?? '', description: content.slice(0, 24_000) });
  }
  return webContextBlocks([...sources.values()]);
}
