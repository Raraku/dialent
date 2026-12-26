import { z } from 'zod';
import { savedAttachmentsSchema } from './attachments';
import { agentBriefSchema, intentionSchema, modelIdSchema, type AgentBrief } from './contracts';
import { pathPlanSchema } from './paths';

const text = (max: number) => z.string().trim().min(1).max(max);
const candidateSchema = agentBriefSchema.extend({
  name: agentBriefSchema.shape.name.nullable(),
  knowledge_area: agentBriefSchema.shape.knowledge_area.nullable(),
  primary_objective: agentBriefSchema.shape.primary_objective.nullable(),
  first_conversation: z.strictObject({
    focus: text(500).nullable(),
    opening_question: text(500).nullable(),
  }),
});
const originSchema = z.strictObject({
  path: text(100),
  origin: z.enum(['stated', 'suggested']),
});
const reviewFields = ['knowledge_area', 'primary_objective', 'goal_selection'] as const;
const personalFields = [
  'starting_point',
  'scenario.audience',
  'scenario.position',
  'scenario.event_date',
] as const;
const editableFieldSchema = z.enum([
  'name',
  'knowledge_area',
  'primary_objective',
  'default_intention',
  'approach',
  'first_conversation.focus',
]);
export type DraftEdit = z.infer<typeof editableFieldSchema>;

const guidanceSchema = z.strictObject({
  schema_version: z.literal(1),
  candidate: candidateSchema,
  origins: z.array(originSchema).max(64),
  unresolved: z
    .array(
      z.strictObject({
        field: text(100),
        reason: text(300),
        blocking: z.boolean(),
      }),
    )
    .max(3),
  next_question: text(500).nullable(),
  goal_options: z
    .array(
      z.strictObject({
        knowledge_area: text(500),
        primary_objective: text(2000),
      }),
    )
    .max(3),
  path_proposal: pathPlanSchema.nullable().optional(),
});

const generationSchema = guidanceSchema.extend({
  origins: z
    .array(
      originSchema.extend({
        path: text(110)
          .transform((path) => path.replace(/^candidate\./, ''))
          .pipe(text(100)),
        origin: z.enum(['stated', 'suggested', 'previous_stated']),
        source_ids: z.array(text(40)).max(8),
      }),
    )
    .max(64),
  path_proposal: z.unknown().optional(),
});
export type GoalOption = z.infer<typeof guidanceSchema>['goal_options'][number];
export type DraftGuidance = z.infer<typeof guidanceSchema>;

export function draftQuestion(guidance?: DraftGuidance) {
  return (
    guidance?.next_question ??
    (guidance?.goal_options.length ? 'Which goal would you like to work on first?' : null)
  );
}

export const draftDetailsSchema = z.strictObject({
  name: z.string().max(120).optional(),
  area: z.string().max(500),
  intention: intentionSchema,
  approach: z.string().max(200),
  objective: z.string().max(2000).optional(),
  focus: z.string().max(500).optional(),
  edits: z.array(editableFieldSchema).max(6).optional(),
  guidance: guidanceSchema.optional(),
  selectedGoal: guidanceSchema.shape.goal_options.element.optional(),
  questions: z.number().int().min(0).max(100).optional(),
  draftingModel: modelIdSchema.optional(),
  attachments: savedAttachmentsSchema.optional(),
  pathReview: pathPlanSchema.optional(),
  keepOneAgent: z.literal(true).optional(),
});
export type DraftDetails = z.infer<typeof draftDetailsSchema>;

export function fieldOrigin(details: DraftDetails | undefined, path: string, fallback: string) {
  if (details?.edits?.some((field) => field === path || path.startsWith(`${field}.`)))
    return 'Edited';
  if (details?.selectedGoal && (path === 'knowledge_area' || path === 'primary_objective'))
    return 'Selected';
  const origin = details?.guidance?.origins.find(
    (item) => item.path === path || item.path.startsWith(`${path}.`),
  )?.origin;
  return origin === 'suggested' ? 'Suggested' : origin === 'stated' ? 'From your input' : fallback;
}

export function leafPaths(value: unknown, prefix = '', includeNull = false): string[] {
  if (value === null) return includeNull ? [prefix] : [];
  if (typeof value !== 'object') return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    key === 'schema_version' && !prefix
      ? []
      : leafPaths(child, prefix ? `${prefix}.${key}` : key, includeNull),
  );
}

export function atPath(value: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (current, key) =>
        current !== null && typeof current === 'object'
          ? (current as Record<string, unknown>)[key]
          : undefined,
      value,
    );
}

export function previousStatedFields(guidance: DraftGuidance) {
  return Object.fromEntries(
    guidance.origins
      .filter(({ origin }) => origin === 'stated')
      .map(({ path }) => [path, atPath(guidance.candidate, path)]),
  );
}

export function acceptedFieldOrigins(brief: AgentBrief, details: DraftDetails) {
  const guidance = details.guidance;
  return Object.fromEntries(
    leafPaths(brief).map((path) => {
      const edited = details.edits?.some((field) => path === field || path.startsWith(`${field}.`));
      const unchanged = guidance && atPath(brief, path) === atPath(guidance.candidate, path);
      const original = unchanged && guidance.origins.find((item) => item.path === path)?.origin;
      const selected =
        details.selectedGoal && (path === 'knowledge_area' || path === 'primary_objective');
      const origin = edited
        ? 'user_edit'
        : selected
          ? 'suggested'
          : original || (!guidance && path === 'primary_objective' ? 'stated' : 'suggested');
      return [path, origin] as const;
    }),
  );
}

/** Validate every proposed leaf and strip request-local references before persistence. */
export function validateGuidance(
  value: unknown,
  sourceIds: ReadonlySet<string>,
  priorStated: Readonly<Record<string, unknown>> = {},
  userFields: Readonly<Record<string, unknown>> = {},
  previous?: DraftGuidance,
): DraftGuidance | null {
  const parsed = generationSchema.safeParse(value);
  if (!parsed.success) return null;
  const { candidate, origins, unresolved, goal_options, next_question, path_proposal, ...rest } =
    parsed.data;
  const leaves = new Set(leafPaths(candidate));
  const knownPaths = new Set([...leafPaths(candidate, '', true), ...reviewFields]);
  const seen = new Set<string>();
  const fieldOrigins: DraftGuidance['origins'] = [];
  for (const entry of origins) {
    const { path } = entry;
    let { origin, source_ids } = entry;
    const proposed = atPath(candidate, path);
    const userEdit = atPath(userFields, path);
    const onlySource = source_ids.length === 1 ? source_ids[0] : undefined;
    if (origin === 'previous_stated' && onlySource === 'previous_stated') origin = 'stated';
    // A citation to prior draft data can keep only the provenance already verified for this value.
    if (
      origin !== 'suggested' &&
      (onlySource === 'previous_guidance' || onlySource === 'previous_user_fields') &&
      userEdit === undefined &&
      atPath(previous?.candidate, path) === proposed
    ) {
      const original = previous?.origins.find((item) => item.path === path)?.origin;
      if (original && (origin === 'stated' || original === 'stated')) {
        origin = original;
        source_ids = original === 'stated' ? ['previous_stated'] : [];
      }
    }
    const retained =
      source_ids.includes('previous_stated') &&
      Object.hasOwn(priorStated, path) &&
      priorStated[path] === proposed;
    const edited = source_ids.includes('previous_user_fields') && userEdit === proposed;
    const direct = source_ids.some((id) => id === 'goal' || id === 'answer');
    const purpose = path === 'knowledge_area' || path === 'primary_objective';
    const personal = personalFields.some((field) => field === path);
    if (
      !leaves.has(path) ||
      seen.has(path) ||
      origin === 'previous_stated' ||
      new Set(source_ids).size !== source_ids.length ||
      source_ids.some((id) => !sourceIds.has(id)) ||
      (source_ids.includes('previous_stated') && !retained) ||
      (source_ids.includes('previous_user_fields') && !edited) ||
      (origin === 'stated' &&
        !retained &&
        !direct &&
        !edited &&
        (purpose || !source_ids.includes('notes'))) ||
      (personal && (origin !== 'stated' || (!direct && !retained)))
    )
      return null;
    seen.add(path);
    fieldOrigins.push({ path, origin });
  }
  if (
    seen.size !== leaves.size ||
    unresolved.some(
      ({ field, blocking }) =>
        !knownPaths.has(field) || (blocking && !reviewFields.some((item) => item === field)),
    ) ||
    goal_options.length === 1 ||
    new Set(goal_options.map((item) => JSON.stringify(item))).size !== goal_options.length
  )
    return null;
  const path = pathPlanSchema.safeParse(path_proposal);
  const offer =
    path.success &&
    !goal_options.length &&
    !unresolved.some(({ blocking }) => blocking) &&
    candidate.knowledge_area &&
    candidate.primary_objective &&
    path.data.modules.every(({ skipped }) => skipped !== true)
      ? {
          ...path.data,
          modules: path.data.modules.map(({ skipped: _skipped, ...module }) => module),
        }
      : null;
  return {
    ...rest,
    candidate,
    unresolved,
    goal_options,
    next_question: offer ? null : next_question,
    origins: fieldOrigins,
    ...(path_proposal !== undefined ? { path_proposal: offer } : {}),
  };
}

export function recoverDraftOrigins(
  value: unknown,
  sourceIds: ReadonlySet<string>,
  priorStated: Readonly<Record<string, unknown>>,
  userFields: Readonly<Record<string, unknown>>,
  previous?: DraftGuidance,
): DraftGuidance | null {
  const parsed = generationSchema.safeParse(value);
  if (!parsed.success) return null;
  const { candidate, origins } = parsed.data;
  const byPath = new Map(origins.map((entry) => [entry.path, entry]));
  if (byPath.size !== origins.length) return null;

  const unchangedStatedValue = (path: string) =>
    Object.hasOwn(priorStated, path) && priorStated[path] === atPath(candidate, path);
  const unsupportedPersonalFields = new Set<string>(
    personalFields.filter((path) => {
      const entry = byPath.get(path);
      return (
        atPath(candidate, path) != null &&
        !unchangedStatedValue(path) &&
        (!entry || (entry.origin === 'suggested' && entry.source_ids.length === 0))
      );
    }),
  );
  const cleaned: typeof candidate = {
    ...candidate,
    starting_point: unsupportedPersonalFields.has('starting_point')
      ? null
      : candidate.starting_point,
    scenario: candidate.scenario && {
      ...candidate.scenario,
      audience: unsupportedPersonalFields.has('scenario.audience')
        ? null
        : candidate.scenario.audience,
      position: unsupportedPersonalFields.has('scenario.position')
        ? null
        : candidate.scenario.position,
      event_date: unsupportedPersonalFields.has('scenario.event_date')
        ? null
        : candidate.scenario.event_date,
    },
  };

  const completedOrigins = origins.filter(({ path }) => !unsupportedPersonalFields.has(path));
  for (const path of leafPaths(cleaned)) {
    if (byPath.has(path)) continue;
    if (unchangedStatedValue(path)) {
      completedOrigins.push({ path, origin: 'stated', source_ids: ['previous_stated'] });
    } else {
      completedOrigins.push({ path, origin: 'suggested', source_ids: [] });
    }
  }
  return validateGuidance(
    { ...parsed.data, candidate: cleaned, origins: completedOrigins },
    sourceIds,
    priorStated,
    userFields,
    previous,
  );
}

export function blockingField(details: DraftDetails) {
  const guidance = details.guidance;
  if (!guidance) return undefined;
  if (
    guidance.goal_options.length ||
    guidance.unresolved.some(({ field, blocking }) => field === 'goal_selection' && blocking)
  )
    return 'goal_selection';
  if (
    !details.area.trim() ||
    (guidance.unresolved.some(({ field, blocking }) => field === 'knowledge_area' && blocking) &&
      !details.edits?.includes('knowledge_area'))
  )
    return 'knowledge_area';
  if (
    !details.objective?.trim() ||
    (guidance.unresolved.some(({ field, blocking }) => field === 'primary_objective' && blocking) &&
      !details.edits?.includes('primary_objective'))
  )
    return 'primary_objective';
  return undefined;
}

export function applyGuidance(details: DraftDetails, guidance: DraftGuidance): DraftDetails {
  const edited = new Set(details.edits);
  const candidate = guidance.candidate;
  return {
    ...details,
    guidance,
    area: edited.has('knowledge_area')
      ? details.area
      : (details.selectedGoal?.knowledge_area ?? candidate.knowledge_area ?? ''),
    objective: edited.has('primary_objective')
      ? (details.objective ?? '')
      : (details.selectedGoal?.primary_objective ?? candidate.primary_objective ?? ''),
    intention: edited.has('default_intention') ? details.intention : candidate.default_intention,
    approach: edited.has('approach') ? details.approach : (candidate.approach.preferences[0] ?? ''),
    questions: (details.questions ?? 0) + Number(guidance.next_question !== null),
  };
}
