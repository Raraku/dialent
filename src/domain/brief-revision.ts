import { z } from 'zod';
import type { AgentBrief } from './contracts';
import { atPath, leafPaths } from './draft-guidance';

export const fieldOriginsSchema = z.record(
  z.string().min(1).max(100),
  z.enum(['stated', 'suggested', 'user_edit', 'accepted']),
);
export type FieldOrigins = z.infer<typeof fieldOriginsSchema>;

export type BriefConfiguration = {
  revision: number;
  compiledPrompt: string;
  configHash: string;
  templateVersion: number;
  rendererVersion: number;
  draftingModel: string | null;
  createdAt: string | null;
  fieldOrigins: FieldOrigins | null;
};

export function changedFieldOrigins(
  base: AgentBrief,
  candidate: AgentBrief,
  previous: { brief: AgentBrief; fieldOrigins?: FieldOrigins | undefined } | undefined,
  origin: 'user_edit' | 'suggested',
): FieldOrigins {
  return Object.fromEntries(
    leafPaths(candidate).flatMap((path) => {
      const value = atPath(candidate, path);
      if (value === atPath(base, path)) return [];
      const saved =
        previous && value === atPath(previous.brief, path)
          ? (previous.fieldOrigins?.[path] ?? 'accepted')
          : origin;
      return [[path, saved]];
    }),
  );
}

export function revisedFieldOrigins(
  base: AgentBrief,
  candidate: AgentBrief,
  accepted: FieldOrigins | null,
  changes: FieldOrigins | undefined,
): FieldOrigins {
  return Object.fromEntries(
    leafPaths(candidate).map((path) => [
      path,
      (atPath(candidate, path) === atPath(base, path) ? accepted?.[path] : changes?.[path]) ??
        'accepted',
    ]),
  );
}
