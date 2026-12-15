import { z } from 'zod';
import {
  agentIdSchema,
  intentionSchema,
  maxPathMemory,
  type Agent,
  type AgentBrief,
  type AgentId,
  type MemorySource,
  type Session,
} from './contracts';
import { agentMemory } from './continuity';

export const maxPathModules = 12;
const text = (max: number) => z.string().trim().min(1).max(max);
const minutes = z.union([z.literal(5), z.literal(10), z.literal(15)]);
export const plannedModuleSchema = z
  .strictObject({
    name: text(120),
    objective: text(500),
    focus: text(500),
    opening_question: text(500),
    intention: intentionSchema,
    situation: text(1000).nullable(),
    minutes,
    optional: z.boolean(),
    skipped: z.boolean().optional(),
  })
  .refine((module) => module.intention !== 'prepare' || Boolean(module.situation));
export type PlannedModule = z.infer<typeof plannedModuleSchema>;

export const pathPlanSchema = z.strictObject({
  name: text(120),
  area: text(500),
  objective: text(2000),
  modules: z
    .array(plannedModuleSchema)
    .min(2)
    .max(maxPathModules)
    .refine(
      (modules) => new Set(modules.map(({ name }) => name.toLowerCase())).size === modules.length,
      'Give each module a distinct name.',
    ),
});
export type PathPlan = z.infer<typeof pathPlanSchema>;

export function planFromAgent(brief: AgentBrief, additionalModules: readonly PlannedModule[]) {
  const startingModule: PlannedModule = {
    name: brief.name,
    objective: brief.primary_objective.slice(0, 500).trimEnd(),
    focus: brief.first_conversation.focus,
    opening_question: brief.first_conversation.opening_question,
    intention: brief.default_intention,
    situation:
      brief.scenario?.situation ??
      (brief.default_intention === 'prepare' ? brief.first_conversation.focus : null),
    minutes: 10,
    optional: false,
  };
  const plan = pathPlanSchema.safeParse({
    name: brief.name,
    area: brief.knowledge_area,
    objective: brief.primary_objective,
    modules: [startingModule, ...additionalModules],
  });
  return plan.success ? plan.data : null;
}

const moduleStatus = z.enum(['pending', 'done', 'skipped']);
const pathModuleSchema = z.strictObject({ agentId: agentIdSchema, status: moduleStatus, minutes });
export type PathModule = z.infer<typeof pathModuleSchema>;
export const pathSchema = z.strictObject({
  id: text(140),
  revision: z.number().int().positive(),
  draftRevision: z.number().int().positive(),
  name: pathPlanSchema.shape.name,
  area: pathPlanSchema.shape.area,
  objective: pathPlanSchema.shape.objective,
  modules: z
    .array(pathModuleSchema)
    .min(1)
    .max(maxPathModules)
    .refine((modules) => new Set(modules.map(({ agentId }) => agentId)).size === modules.length),
});
export type Path = z.infer<typeof pathSchema>;

const pathChangesSchema = z
  .array(
    z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('status'),
        agentId: agentIdSchema,
        status: z.enum(['pending', 'skipped']),
      }),
      z.strictObject({
        kind: z.literal('reword'),
        agentId: agentIdSchema,
        name: text(120).optional(),
        objective: text(500).optional(),
        focus: text(500).optional(),
      }),
      z.strictObject({ kind: z.literal('add'), module: plannedModuleSchema }),
    ]),
  )
  .max(maxPathModules);
export type PathChange = z.infer<typeof pathChangesSchema>[number];

export function pathVersion(path: Path, agents: readonly Agent[]) {
  return {
    id: path.id,
    revision: path.revision,
    briefs: path.modules
      .map(({ agentId }) => {
        const agent = agents.find(({ id }) => id === agentId);
        return `${agent?.revision ?? 0}:${Number(agent?.archived ?? false)}`;
      })
      .join(','),
  };
}
export type PathVersion = ReturnType<typeof pathVersion>;

export function matchesPathVersion(path: Path, agents: readonly Agent[], version: PathVersion) {
  return (
    path.id === version.id &&
    path.revision === version.revision &&
    pathVersion(path, agents).briefs === version.briefs
  );
}

export function moduleBrief(module: PlannedModule, area: string): AgentBrief {
  return {
    schema_version: 1,
    name: module.name,
    knowledge_area: area,
    primary_objective: module.objective,
    starting_point: null,
    scope: { include: [], exclude: [] },
    approach: { preferences: [] },
    default_intention: module.intention,
    scenario: module.situation
      ? {
          situation: module.situation,
          audience: null,
          ai_role: null,
          position: null,
          event_date: null,
        }
      : null,
    first_conversation: { focus: module.focus, opening_question: module.opening_question },
  };
}

export function rewordModule(brief: AgentBrief, change: Extract<PathChange, { kind: 'reword' }>) {
  return {
    ...brief,
    name: change.name ?? brief.name,
    primary_objective: change.objective ?? brief.primary_objective,
    first_conversation: {
      ...brief.first_conversation,
      focus: change.focus ?? brief.first_conversation.focus,
    },
  };
}

export function pathChanges(value: unknown, path: Path, agents: readonly Agent[]) {
  const parsed = pathChangesSchema.safeParse(value);
  if (!parsed.success) return null;
  const changes: PathChange[] = [];
  const seen = new Set<string>();
  const names = new Map(
    path.modules.map(({ agentId }) => [
      agentId as string,
      agents.find(({ id }) => id === agentId)?.brief.name.toLowerCase(),
    ]),
  );
  let additions = 0;
  for (const change of parsed.data) {
    if (change.kind === 'add') {
      if (change.module.skipped !== undefined) return null;
      names.set(`new-${++additions}`, change.module.name.toLowerCase());
      changes.push(change);
      continue;
    }
    const key = `${change.kind}:${change.agentId}`;
    const module = path.modules.find(({ agentId }) => agentId === change.agentId);
    const agent = agents.find(({ id }) => id === change.agentId);
    if (!module || !agent || agent.archived || seen.has(key)) return null;
    seen.add(key);
    if (change.kind === 'status') {
      if (module.status === 'done') return null;
      if (change.status !== module.status) changes.push(change);
    } else {
      const brief = rewordModule(agent.brief, change);
      names.set(agent.id, brief.name.toLowerCase());
      if (
        brief.name !== agent.brief.name ||
        brief.primary_objective !== agent.brief.primary_objective ||
        brief.first_conversation.focus !== agent.brief.first_conversation.focus
      )
        changes.push(change);
    }
  }
  // Agent brief edits can already have produced matching titles. Only gate new names.
  const introducedNames = changes.flatMap((change) =>
    change.kind === 'add'
      ? [change.module.name.toLowerCase()]
      : change.kind === 'reword' && change.name
        ? [change.name.toLowerCase()]
        : [],
  );
  if (
    names.size > maxPathModules ||
    introducedNames.some((name) => [...names.values()].filter((item) => item === name).length > 1)
  )
    return null;
  return changes;
}

export function pathForAgent(paths: readonly Path[], agentId: AgentId) {
  for (const path of paths) {
    const index = path.modules.findIndex((module) => module.agentId === agentId);
    if (index !== -1) return { path, index, module: path.modules[index]! };
  }
  return undefined;
}

export function pathProgress(path: Path) {
  const resolved = path.modules.filter(({ status }) => status !== 'pending').length;
  return `${resolved} of ${path.modules.length} done`;
}

export function nextPathModule(path: Path, agents: readonly Agent[], after?: AgentId) {
  const modules = path.modules.map((module, index) => ({
    module,
    index,
    agent: agents.find(({ id, archived }) => id === module.agentId && !archived),
  }));
  const next = modules.filter(
    ({ module, agent }) => agent && module.status === 'pending' && module.agentId !== after,
  );
  const index = path.modules.findIndex(({ agentId }) => agentId === after);
  const entry = next.find((item) => item.index > index) ?? next[0];
  return entry?.agent && { ...entry, agent: entry.agent };
}

export type PathMemory = ReturnType<typeof earlierPathMemory>[number];

export function earlierPathMemory(
  paths: readonly Path[],
  agents: readonly Agent[],
  agentId: AgentId,
  sessions: readonly Session[],
  sources?: readonly MemorySource[],
) {
  const entry = pathForAgent(paths, agentId);
  if (!entry) return [];
  return entry.path.modules
    .slice(0, entry.index)
    .map((module, index) => ({ ...module, index }))
    .reverse()
    .flatMap((module) => {
      const agent = agents.find(({ id }) => id === module.agentId);
      if (!agent) return [];
      const pinned = sources?.find((source) =>
        sessions.some(({ id, agent_id }) => id === source.session_id && agent_id === agent.id),
      );
      if (sources && !pinned) return [];
      const memory = agentMemory(agent, sessions, pinned ? [pinned] : undefined)[0];
      return memory && (memory.concepts.length || memory.questions.length)
        ? [{ ...memory, name: agent.brief.name, moduleNumber: module.index + 1 }]
        : [];
    })
    .slice(0, maxPathMemory);
}
