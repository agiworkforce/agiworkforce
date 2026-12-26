/**
 * Council: several models work on one request as a team.
 *
 * An architect plans, responders answer without seeing each other, reviewers
 * criticise the answers without knowing who wrote them, authors revise only
 * what a reviewer objected to, and an adjudicator writes the one final answer.
 * Every surface reads and drives a council through the shapes in this file; the
 * server owns execution, prices and limits.
 */
import { isEffort, type Effort } from '@agiworkforce/types';
import { z } from 'zod';

import { AgentTaskStateSchema } from './agent-events';
import councilStarters from './council-starters.json' with { type: 'json' };

export const COUNCIL_PATH = '/api/council';
export const COUNCIL_ESTIMATE_PATH = `${COUNCIL_PATH}/estimate`;
export const COUNCIL_PRESETS_PATH = `${COUNCIL_PATH}/presets`;
export const COUNCIL_RUNS_PATH = `${COUNCIL_PATH}/runs`;

export function councilPresetPath(presetId: string): string {
  return `${COUNCIL_PRESETS_PATH}/${encodeURIComponent(presetId)}`;
}

export function councilRunPath(runId: string): string {
  return `${COUNCIL_RUNS_PATH}/${encodeURIComponent(runId)}`;
}

export function councilRunActionsPath(runId: string): string {
  return `${councilRunPath(runId)}/actions`;
}

export function councilAgentPath(runId: string, agentId: string): string {
  return `${councilRunPath(runId)}/agents/${encodeURIComponent(agentId)}`;
}

/** What a seat does in the pipeline. A specialist's craft is its role, not its function. */
export const COUNCIL_FUNCTIONS = [
  'architect',
  'challenger',
  'specialist',
  'responder',
  'reviewer',
  'adjudicator',
  'verifier',
] as const;
export const CouncilFunctionSchema = z.enum(COUNCIL_FUNCTIONS);
export type CouncilFunction = z.infer<typeof CouncilFunctionSchema>;

/** The role id of a seat the person described themselves. */
export const COUNCIL_CUSTOM_ROLE = 'custom';

const ROLE_ID = /^[a-z][a-z0-9-]{0,39}$/;
const SEAT_ID = /^[a-z][a-z0-9-]{0,39}$/;

export const COUNCIL_LIMITS = {
  maxSeats: 24,
  minResponders: 2,
  maxResponders: 8,
  maxChallengers: 3,
  maxReviewers: 5,
  maxVerifiers: 2,
  maxSpecialists: 12,
  maxAgents: 32,
  maxReviewRounds: 3,
  maxParallel: 8,
  minMinutes: 5,
  maxMinutes: 240,
  maxDepth: 2,
  maxPresets: 50,
  maxPresetNameChars: 80,
  maxSeatNameChars: 60,
  maxSeatInstructionsChars: 2_000,
  maxObjectiveChars: 100_000,
  maxAttached: 10,
  maxAttachedChars: 100_000,
  maxMessageChars: 4_000,
} as const;

const EffortSchema = z.custom<Effort>((value) => isEffort(value), 'Unknown effort');

export const CouncilSeatSchema = z
  .object({
    id: z.string().regex(SEAT_ID),
    function: CouncilFunctionSchema,
    /** A role id from the catalog the server sends, or `custom`. */
    role: z.string().regex(ROLE_ID),
    name: z.string().trim().min(1).max(COUNCIL_LIMITS.maxSeatNameChars).optional(),
    instructions: z.string().trim().max(COUNCIL_LIMITS.maxSeatInstructionsChars).optional(),
    /** A catalog model id, or null to let the council choose for the role. */
    model: z.string().trim().min(1).max(200).nullable(),
    effort: EffortSchema.nullable().optional(),
  })
  .strict();
export type CouncilSeat = z.infer<typeof CouncilSeatSchema>;

export const COUNCIL_PRIORITIES = ['economy', 'balanced', 'quality'] as const;
export const CouncilPrioritySchema = z.enum(COUNCIL_PRIORITIES);
export type CouncilPriority = z.infer<typeof CouncilPrioritySchema>;

export const COUNCIL_DIVERSITY = ['different_makers', 'any'] as const;
export const CouncilDiversitySchema = z.enum(COUNCIL_DIVERSITY);
export type CouncilDiversity = z.infer<typeof CouncilDiversitySchema>;

/**
 * What one council may use. A person whose plan pays states a share of the
 * plan's week, and a person whose bought credits pay states credits, because a
 * plan's allowance is never stated in credits (D-2026-12-01-09).
 */
export const CouncilSpendLimitSchema = z.discriminatedUnion('unit', [
  z.object({ unit: z.literal('plan_percent'), value: z.number().min(1).max(100) }).strict(),
  z.object({ unit: z.literal('credits'), value: z.number().positive().max(1_000_000) }).strict(),
]);
export type CouncilSpendLimit = z.infer<typeof CouncilSpendLimitSchema>;

export const CouncilRunLimitsSchema = z
  .object({
    /** Rounds in which authors answer objections. Zero reviews once and revises nothing. */
    reviewRounds: z.number().int().min(0).max(COUNCIL_LIMITS.maxReviewRounds),
    /** Everyone who may take part, agents added while the council works included. */
    maxAgents: z.number().int().min(4).max(COUNCIL_LIMITS.maxAgents),
    maxParallel: z.number().int().min(1).max(COUNCIL_LIMITS.maxParallel),
    maxMinutes: z.number().int().min(COUNCIL_LIMITS.minMinutes).max(COUNCIL_LIMITS.maxMinutes),
    maxInputTokens: z.number().int().positive().max(50_000_000).nullable(),
    maxOutputTokens: z.number().int().positive().max(10_000_000).nullable(),
    /** Null uses the upper figure of the estimate shown before the start. */
    spend: CouncilSpendLimitSchema.nullable(),
    /** The most one agent may use, as a share of the council's own limit. */
    agentSharePercent: z.number().int().min(10).max(100).nullable(),
  })
  .strict();
export type CouncilRunLimits = z.infer<typeof CouncilRunLimitsSchema>;

function count(seats: readonly CouncilSeat[], fn: CouncilFunction): number {
  return seats.filter((seat) => seat.function === fn).length;
}

export const CouncilConfigSchema = z
  .object({
    version: z.literal(1),
    seats: z.array(CouncilSeatSchema).min(4).max(COUNCIL_LIMITS.maxSeats),
    priority: CouncilPrioritySchema,
    diversity: CouncilDiversitySchema,
    webResearch: z.boolean(),
    codeExecution: z.boolean(),
    /** Whether the architect and team leads may add specialists within the limits. */
    delegation: z.boolean(),
    /** Whether the council waits for the person to approve the plan before it works. */
    approvePlan: z.boolean(),
    limits: CouncilRunLimitsSchema,
  })
  .strict()
  .superRefine((config, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message });
    const ids = new Set(config.seats.map((seat) => seat.id));
    if (ids.size !== config.seats.length) issue(['seats'], 'Each seat needs its own id.');
    if (count(config.seats, 'architect') !== 1) issue(['seats'], 'A council has one lead.');
    if (count(config.seats, 'adjudicator') !== 1) {
      issue(['seats'], 'A council has one final decision maker.');
    }
    const responders = count(config.seats, 'responder');
    if (responders < COUNCIL_LIMITS.minResponders) {
      issue(['seats'], `Add at least ${COUNCIL_LIMITS.minResponders} independent responders.`);
    }
    if (responders > COUNCIL_LIMITS.maxResponders) {
      issue(['seats'], `Use at most ${COUNCIL_LIMITS.maxResponders} independent responders.`);
    }
    const reviewers = count(config.seats, 'reviewer');
    if (reviewers < 1) issue(['seats'], 'Add at least one reviewer.');
    if (reviewers > COUNCIL_LIMITS.maxReviewers) {
      issue(['seats'], `Use at most ${COUNCIL_LIMITS.maxReviewers} reviewers.`);
    }
    if (count(config.seats, 'challenger') > COUNCIL_LIMITS.maxChallengers) {
      issue(['seats'], `Use at most ${COUNCIL_LIMITS.maxChallengers} plan reviewers.`);
    }
    if (count(config.seats, 'verifier') > COUNCIL_LIMITS.maxVerifiers) {
      issue(['seats'], `Use at most ${COUNCIL_LIMITS.maxVerifiers} fact checkers.`);
    }
    if (count(config.seats, 'specialist') > COUNCIL_LIMITS.maxSpecialists) {
      issue(['seats'], `Use at most ${COUNCIL_LIMITS.maxSpecialists} specialists.`);
    }
    if (config.seats.length > config.limits.maxAgents) {
      issue(['limits', 'maxAgents'], 'The agent limit is lower than the number of seats.');
    }
    config.seats.forEach((seat, index) => {
      if (seat.role === COUNCIL_CUSTOM_ROLE && !seat.name) {
        issue(['seats', index, 'name'], 'Name this role.');
      }
    });
  });
export type CouncilConfig = z.infer<typeof CouncilConfigSchema>;

export const CouncilRoleSchema = z.object({
  id: z.string().regex(ROLE_ID),
  label: z.string(),
  description: z.string(),
  functions: z.array(CouncilFunctionSchema).min(1),
  usesWeb: z.boolean(),
  usesCode: z.boolean(),
});
export type CouncilRole = z.infer<typeof CouncilRoleSchema>;

const StarterConfigSchema = z.object({
  id: z.string().regex(ROLE_ID),
  name: z.string().min(1).max(COUNCIL_LIMITS.maxPresetNameChars),
  description: z.string().min(1).max(200),
  config: CouncilConfigSchema,
});
export type CouncilStarter = z.infer<typeof StarterConfigSchema>;

/** Ready-made configurations to begin from. Data only: the engine reads none of them. */
export const COUNCIL_STARTERS: readonly CouncilStarter[] = Object.freeze(
  z.array(StarterConfigSchema).parse(councilStarters.starters),
);

export const CouncilPresetSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(COUNCIL_LIMITS.maxPresetNameChars),
  config: CouncilConfigSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type CouncilPreset = z.infer<typeof CouncilPresetSchema>;

export const CouncilPresetWriteSchema = z
  .object({
    name: z.string().trim().min(1).max(COUNCIL_LIMITS.maxPresetNameChars),
    config: CouncilConfigSchema,
  })
  .strict();
export type CouncilPresetWrite = z.infer<typeof CouncilPresetWriteSchema>;

export const CouncilPresetsReplySchema = z.object({ presets: z.array(CouncilPresetSchema) });
export const CouncilPresetReplySchema = z.object({ preset: CouncilPresetSchema });

/** Why a seat's chosen model cannot be used, and what the council offers in its place. */
export const COUNCIL_SEAT_ISSUES = [
  'model_retired',
  'model_unavailable',
  'plan_required',
  'workspace_blocked',
  'context_too_small',
  'tools_unsupported',
  'no_model_available',
] as const;
export const CouncilSeatIssueSchema = z.object({
  code: z.enum(COUNCIL_SEAT_ISSUES),
  message: z.string(),
  suggestedModel: z.string().nullable(),
  suggestedModelName: z.string().nullable(),
});
export type CouncilSeatIssue = z.infer<typeof CouncilSeatIssueSchema>;

export const CouncilResolvedSeatSchema = z.object({
  seatId: z.string(),
  function: CouncilFunctionSchema,
  role: z.string(),
  roleLabel: z.string(),
  name: z.string(),
  model: z.string().nullable(),
  modelName: z.string().nullable(),
  maker: z.string().nullable(),
  makerName: z.string().nullable(),
  /** True when the person named no model and the council chose this one. */
  chosenByCouncil: z.boolean(),
  issue: CouncilSeatIssueSchema.nullable(),
});
export type CouncilResolvedSeat = z.infer<typeof CouncilResolvedSeatSchema>;

/**
 * An amount in the unit its payer may see: a whole percentage of the plan's
 * week, or credits. Both are null when neither can be stated.
 */
export const CouncilAmountSchema = z.object({
  planPercent: z.number().min(0).nullable(),
  credits: z.number().min(0).nullable(),
});
export type CouncilAmount = z.infer<typeof CouncilAmountSchema>;

export const CouncilTokensSchema = z.object({
  input: z.number().int().min(0),
  output: z.number().int().min(0),
  /** Input the provider reported as read from its prompt cache, part of `input`. */
  cachedInput: z.number().int().min(0),
});
export type CouncilTokens = z.infer<typeof CouncilTokensSchema>;

export const CouncilEstimateSchema = z.object({
  /** False when a model has no usable price, in which case no figure is stated. */
  priced: z.boolean(),
  unpricedModels: z.array(z.string()),
  funding: z.enum(['plan', 'credits']),
  typical: CouncilAmountSchema,
  /** What the council cannot exceed with this configuration. */
  ceiling: CouncilAmountSchema,
  typicalTokens: CouncilTokensSchema,
  ceilingTokens: CouncilTokensSchema,
  agents: z.number().int().min(0),
  typicalCalls: z.number().int().min(0),
  ceilingCalls: z.number().int().min(0),
  seats: z.array(
    z.object({
      seatId: z.string(),
      sharePercent: z.number().min(0).max(100),
      typicalTokens: CouncilTokensSchema,
    }),
  ),
  models: z.array(
    z.object({
      model: z.string(),
      modelName: z.string(),
      makerName: z.string(),
      sharePercent: z.number().min(0).max(100),
    }),
  ),
  suggestedLimit: CouncilSpendLimitSchema.nullable(),
  minimumLimit: CouncilSpendLimitSchema.nullable(),
  /** What to know before it starts: that it may have to wait, who pays the rest, or what it goes without. */
  shortfall: z.string().nullable(),
});
export type CouncilEstimate = z.infer<typeof CouncilEstimateSchema>;

export const COUNCIL_CONFIG_SOURCES = ['default', 'custom'] as const;

export const CouncilEstimateRequestSchema = z
  .object({
    /** Absent for the Default Council. */
    config: CouncilConfigSchema.optional(),
    objectiveChars: z.number().int().min(0).max(COUNCIL_LIMITS.maxObjectiveChars),
    /** How many of those are in a script that has about one token for each character. */
    denseChars: z.number().int().min(0).max(COUNCIL_LIMITS.maxObjectiveChars).optional(),
    conversationId: z.string().uuid().optional(),
    /** The project a chat that is not saved yet would be in, whose files every agent reads. */
    projectId: z.string().uuid().optional(),
  })
  .strict();
export type CouncilEstimateRequest = z.infer<typeof CouncilEstimateRequestSchema>;

export const CouncilEstimateReplySchema = z.object({
  config: CouncilConfigSchema,
  seats: z.array(CouncilResolvedSeatSchema),
  estimate: CouncilEstimateSchema,
  ready: z.boolean(),
});
export type CouncilEstimateReply = z.infer<typeof CouncilEstimateReplySchema>;

export const COUNCIL_UNAVAILABLE_REASONS = [
  'plan',
  'workspace',
  'turned_off',
  'not_released',
] as const;

export const CouncilOverviewReplySchema = z.object({
  available: z.boolean(),
  unavailable: z
    .object({
      reason: z.enum(COUNCIL_UNAVAILABLE_REASONS),
      message: z.string(),
    })
    .nullable(),
  roles: z.array(CouncilRoleSchema),
  /** The bounds this account's configurations are held to. */
  bounds: z.object({
    maxResponders: z.number().int(),
    maxAgents: z.number().int(),
    maxReviewRounds: z.number().int(),
    maxParallel: z.number().int(),
    maxMinutes: z.number().int(),
    webResearch: z.boolean(),
    codeExecution: z.boolean(),
  }),
  defaultCouncil: z.object({
    config: CouncilConfigSchema,
    seats: z.array(CouncilResolvedSeatSchema),
  }),
  starters: z.array(StarterConfigSchema),
  presets: z.array(CouncilPresetSchema),
});
export type CouncilOverviewReply = z.infer<typeof CouncilOverviewReplySchema>;

/** Text the person attached, such as a page they had open. Shown to the agents as material. */
export const CouncilAttachedTextSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    url: z.string().url().max(2_000).optional(),
    text: z.string().trim().min(1).max(COUNCIL_LIMITS.maxAttachedChars),
  })
  .strict();
export type CouncilAttachedText = z.infer<typeof CouncilAttachedTextSchema>;

export const CouncilStartRequestSchema = z
  .object({
    /** The client's id for this start. The same id returns the same council. */
    requestId: z.string().regex(/^[A-Za-z0-9_-]{8,80}$/),
    conversationId: z.string().uuid(),
    userMessageId: z.string().uuid(),
    assistantMessageId: z.string().uuid(),
    parentMessageId: z.string().uuid().nullable().optional(),
    /** The person's own words. They become their message in the chat. */
    objective: z.string().trim().min(1).max(COUNCIL_LIMITS.maxObjectiveChars),
    attached: z.array(CouncilAttachedTextSchema).max(COUNCIL_LIMITS.maxAttached).optional(),
    config: CouncilConfigSchema.optional(),
    /**
     * The upper figure of the estimate the person was shown (`suggestedLimit`), when the
     * configuration sets no limit. The council never gets more than they were told.
     */
    limit: CouncilSpendLimitSchema.optional(),
    /**
     * Asks for the council this request id already began, and never begins one. For a
     * start that got no answer and was stopped since.
     */
    onlyIfStarted: z.boolean().optional(),
    surface: z.enum(['web', 'desktop', 'mobile', 'chrome', 'vscode', 'cli']).default('web'),
  })
  .strict();
export type CouncilStartRequest = z.input<typeof CouncilStartRequestSchema>;

/** The stages in the order a council goes through them. */
export const COUNCIL_STAGES = [
  'plan',
  'challenge',
  'work',
  'respond',
  'review',
  'revise',
  'decide',
  'verify',
  'done',
] as const;
export const CouncilStageSchema = z.enum(COUNCIL_STAGES);
export type CouncilStage = z.infer<typeof CouncilStageSchema>;

export const COUNCIL_TASK_STATUSES = [
  'pending',
  'assigned',
  'in_progress',
  'blocked',
  'under_review',
  'completed',
  'failed',
  'cancelled',
  'skipped',
] as const;
export const CouncilTaskStatusSchema = z.enum(COUNCIL_TASK_STATUSES);
export type CouncilTaskStatus = z.infer<typeof CouncilTaskStatusSchema>;

export const COUNCIL_TASK_KINDS = [
  'plan',
  'challenge',
  'finalize_plan',
  'work',
  'lead',
  'replan',
  'respond',
  'review',
  'revise',
  'decide',
  'verify',
  'correct',
  'follow_up',
] as const;
export const CouncilTaskKindSchema = z.enum(COUNCIL_TASK_KINDS);
export type CouncilTaskKind = z.infer<typeof CouncilTaskKindSchema>;

export const COUNCIL_AGENT_STATUSES = [
  'waiting',
  'working',
  'paused',
  'done',
  'failed',
  'cancelled',
] as const;
export const CouncilAgentStatusSchema = z.enum(COUNCIL_AGENT_STATUSES);
export type CouncilAgentStatus = z.infer<typeof CouncilAgentStatusSchema>;

export const COUNCIL_MESSAGE_KINDS = [
  'direct',
  'team',
  'announcement',
  'assignment',
  'review_request',
  'escalation',
  'completion',
  'instruction',
] as const;
export const CouncilMessageKindSchema = z.enum(COUNCIL_MESSAGE_KINDS);
export type CouncilMessageKind = z.infer<typeof CouncilMessageKindSchema>;

export const CouncilAgentSchema = z.object({
  id: z.string().uuid(),
  seatId: z.string().nullable(),
  function: CouncilFunctionSchema,
  role: z.string(),
  roleLabel: z.string(),
  name: z.string(),
  /** The letter reviewers knew this agent's answer by. */
  answerLabel: z.string().nullable(),
  model: z.string(),
  modelName: z.string(),
  makerName: z.string(),
  /** Set when the model first asked for could not answer and this one stood in. */
  replacedModelName: z.string().nullable(),
  team: z.string().nullable(),
  isLead: z.boolean(),
  parentId: z.string().uuid().nullable(),
  depth: z.number().int().min(0),
  responsibility: z.string(),
  status: CouncilAgentStatusSchema,
  /** The person paused it, and it still finishes what it is writing. */
  pausing: z.boolean().default(false),
  tokens: CouncilTokensSchema,
  /** This agent's part of what the council has used so far. */
  sharePercent: z.number().min(0).max(100),
});
export type CouncilAgent = z.infer<typeof CouncilAgentSchema>;

export const CouncilTaskSchema = z.object({
  id: z.string().uuid(),
  agentId: z.string().uuid(),
  kind: CouncilTaskKindSchema,
  stage: CouncilStageSchema,
  round: z.number().int().min(0),
  title: z.string(),
  team: z.string().nullable(),
  status: CouncilTaskStatusSchema,
  attempt: z.number().int().min(1),
  dependsOn: z.array(z.string().uuid()),
  /** The start of what the agent has written, for a list. The whole text is on the agent. */
  preview: z.string(),
  outputChars: z.number().int().min(0),
  /** Why it failed, was skipped or is blocked, in words for the person. */
  note: z.string().nullable(),
  /** True when an identical earlier result was used and no model was called. */
  reused: z.boolean(),
  toolsUsed: z.array(z.string()),
  startedAt: z.string().datetime().nullable(),
  completedAt: z.string().datetime().nullable(),
});
export type CouncilTask = z.infer<typeof CouncilTaskSchema>;

export const CouncilMessageSchema = z.object({
  id: z.string().uuid(),
  kind: CouncilMessageKindSchema,
  /** Null when the person wrote it, or the council itself did (`author`). */
  fromAgentId: z.string().uuid().nullable(),
  author: z.enum(['agent', 'person', 'council']),
  /** Null when it is for a team or everyone. */
  toAgentId: z.string().uuid().nullable(),
  team: z.string().nullable(),
  taskId: z.string().uuid().nullable(),
  body: z.string(),
  createdAt: z.string().datetime(),
});
export type CouncilMessage = z.infer<typeof CouncilMessageSchema>;

export const CouncilArtifactSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  version: z.number().int().min(1),
  agentId: z.string().uuid(),
  taskId: z.string().uuid(),
  chars: z.number().int().min(0),
  createdAt: z.string().datetime(),
});
export type CouncilArtifact = z.infer<typeof CouncilArtifactSchema>;

export const CouncilSourceSchema = z.object({
  url: z.string().url(),
  title: z.string(),
});
export type CouncilSource = z.infer<typeof CouncilSourceSchema>;

export const CouncilPlanSchema = z.object({
  objective: z.string(),
  approach: z.string(),
  workstreams: z.array(
    z.object({ title: z.string(), role: z.string(), team: z.string().nullable() }),
  ),
  completionCriteria: z.array(z.string()),
  /** True when the lead's plan could not be read and the standard plan was used. */
  standard: z.boolean(),
});
export type CouncilPlan = z.infer<typeof CouncilPlanSchema>;

export const COUNCIL_DISAGREEMENT_BASES = ['evidence', 'reasoning', 'unresolved'] as const;

export const CouncilDisagreementSchema = z.object({
  topic: z.string(),
  positions: z.array(z.object({ label: z.string(), position: z.string() })),
  resolution: z.string().nullable(),
  basis: z.enum(COUNCIL_DISAGREEMENT_BASES).nullable(),
  /** True when the decision went with fewer answers than it went against. */
  minority: z.boolean(),
});
export type CouncilDisagreement = z.infer<typeof CouncilDisagreementSchema>;

export const COUNCIL_CHECK_METHODS = ['calculation', 'source', 'tool', 'model'] as const;
export const COUNCIL_CHECK_RESULTS = ['passed', 'failed', 'not_checked'] as const;

export const CouncilCheckSchema = z.object({
  claim: z.string(),
  method: z.enum(COUNCIL_CHECK_METHODS),
  result: z.enum(COUNCIL_CHECK_RESULTS),
  detail: z.string(),
});
export type CouncilCheck = z.infer<typeof CouncilCheckSchema>;

export const COUNCIL_HOLD_REASONS = [
  'person',
  'plan_approval',
  'spend_limit',
  'usage_limit',
  'agent_paused',
] as const;
export type CouncilHoldReason = (typeof COUNCIL_HOLD_REASONS)[number];

export const CouncilHoldSchema = z.object({
  reason: z.enum(COUNCIL_HOLD_REASONS),
  /** Tells apart what one reason can mean: an agent's share of the limit, a start that failed. */
  detail: z.enum(['agent_share', 'not_started']).nullable().default(null),
  message: z.string(),
});
export type CouncilHold = z.infer<typeof CouncilHoldSchema>;

export const COUNCIL_OUTCOMES = ['completed', 'partial', 'failed', 'cancelled'] as const;
export const CouncilOutcomeSchema = z.enum(COUNCIL_OUTCOMES);
export type CouncilOutcome = z.infer<typeof CouncilOutcomeSchema>;

export const CouncilRunSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().uuid().nullable(),
  messageId: z.string().uuid().nullable(),
  /** Rises with every change; a reader sends the last one it has. */
  revision: z.number().int().min(0),
  state: AgentTaskStateSchema,
  outcome: CouncilOutcomeSchema.nullable(),
  stage: CouncilStageSchema,
  hold: CouncilHoldSchema.nullable(),
  /** What the person asked of a working council that it has not done yet. */
  asked: z.enum(['pause', 'finish', 'stop']).nullable().default(null),
  objective: z.string(),
  config: CouncilConfigSchema,
  createdAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
  /** Time spent working. Time spent paused does not count. */
  activeSeconds: z.number().int().min(0),
  estimate: CouncilEstimateSchema.nullable(),
  spent: CouncilAmountSchema,
  /** How much of the council's own limit is used, 0 to 100. */
  limitUsedPercent: z.number().min(0).max(100),
  limit: CouncilAmountSchema,
  tokens: CouncilTokensSchema,
  models: z.array(
    z.object({
      model: z.string(),
      modelName: z.string(),
      makerName: z.string(),
      calls: z.number().int().min(0),
      tokens: CouncilTokensSchema,
      sharePercent: z.number().min(0).max(100),
    }),
  ),
  agents: z.array(CouncilAgentSchema),
  tasks: z.array(CouncilTaskSchema),
  messages: z.array(CouncilMessageSchema),
  artifacts: z.array(CouncilArtifactSchema),
  sources: z.array(CouncilSourceSchema),
  plan: CouncilPlanSchema.nullable(),
  disagreements: z.array(CouncilDisagreementSchema),
  checks: z.array(CouncilCheckSchema),
  /** What the council could not do, in words for the person. */
  limitations: z.array(z.string()),
  /** The final answer, or what is written of it so far. */
  answer: z.string().nullable(),
  continuedFromRunId: z.string().uuid().nullable(),
  canContinue: z.boolean(),
});
export type CouncilRun = z.infer<typeof CouncilRunSchema>;

export const CouncilRunReplySchema = z.object({ run: CouncilRunSchema });
export type CouncilRunReply = z.infer<typeof CouncilRunReplySchema>;

export const CouncilRunPollReplySchema = z.discriminatedUnion('changed', [
  z.object({ changed: z.literal(false), revision: z.number().int().min(0) }),
  z.object({ changed: z.literal(true), run: CouncilRunSchema }),
]);
export type CouncilRunPollReply = z.infer<typeof CouncilRunPollReplySchema>;

export const CouncilStartReplySchema = z.object({
  run: CouncilRunSchema,
  userMessageId: z.string().uuid(),
  assistantMessageId: z.string().uuid(),
});
export type CouncilStartReply = z.infer<typeof CouncilStartReplySchema>;

/** One agent's own conversation: what it was asked, what reached it and what it wrote. */
export const CouncilAgentReplySchema = z.object({
  agent: CouncilAgentSchema,
  turns: z.array(
    z.object({
      taskId: z.string().uuid(),
      kind: CouncilTaskKindSchema,
      title: z.string(),
      status: CouncilTaskStatusSchema,
      round: z.number().int().min(0),
      assignment: z.string(),
      output: z.string(),
      note: z.string().nullable(),
      startedAt: z.string().datetime().nullable(),
      completedAt: z.string().datetime().nullable(),
    }),
  ),
  messages: z.array(CouncilMessageSchema),
  artifacts: z.array(CouncilArtifactSchema.extend({ content: z.string() })),
});
export type CouncilAgentReply = z.infer<typeof CouncilAgentReplySchema>;

const AgentTarget = z.string().uuid();

export const CouncilActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('pause') }).strict(),
  z.object({ action: z.literal('resume') }).strict(),
  z.object({ action: z.literal('cancel') }).strict(),
  /** Stop starting new work and decide with what is there. */
  z.object({ action: z.literal('finish') }).strict(),
  z.object({ action: z.literal('approve_plan') }).strict(),
  z.object({ action: z.literal('set_limit'), spend: CouncilSpendLimitSchema }).strict(),
  z
    .object({
      action: z.literal('message'),
      /** Null for everyone. A message to the lead can change what happens next. */
      agentId: AgentTarget.nullable(),
      body: z.string().trim().min(1).max(COUNCIL_LIMITS.maxMessageChars),
    })
    .strict(),
  z.object({ action: z.literal('pause_agent'), agentId: AgentTarget }).strict(),
  z.object({ action: z.literal('resume_agent'), agentId: AgentTarget }).strict(),
  z.object({ action: z.literal('cancel_agent'), agentId: AgentTarget }).strict(),
  /** Go on from a council that ended early, keeping every finished result. */
  z.object({ action: z.literal('continue') }).strict(),
]);
export type CouncilAction = z.infer<typeof CouncilActionSchema>;

/** The key on an assistant message that a council wrote or is writing. */
export const COUNCIL_MESSAGE_METADATA_KEY = 'council';

/** What a council's message says while it holds no answer, for apps without a council view. */
export const COUNCIL_NOTICES = {
  working: 'The council is working on this.',
  failed: 'The council could not give an answer.',
  cancelled: 'You stopped the council before it had an answer.',
} as const;

const NOTICES: ReadonlySet<string> = new Set(Object.values(COUNCIL_NOTICES));

/** The answer in a council's message, or '' while the message only says how the council stands. */
export function councilAnswerIn(content: string): string {
  return NOTICES.has(content) ? '' : content;
}

export const CouncilMessageReferenceSchema = z.object({
  runId: z.string().uuid(),
  status: z.enum(['running', 'paused', ...COUNCIL_OUTCOMES]),
  agents: z.number().int().min(0),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().optional(),
  /** Time spent working, without the time it was held. */
  activeSeconds: z.number().int().min(0).optional(),
});
export type CouncilMessageReference = z.infer<typeof CouncilMessageReferenceSchema>;

export function readCouncilMessageReference(
  metadata: Record<string, unknown> | null | undefined,
): CouncilMessageReference | null {
  const parsed = CouncilMessageReferenceSchema.safeParse(metadata?.[COUNCIL_MESSAGE_METADATA_KEY]);
  return parsed.success ? parsed.data : null;
}

const ENDED: ReadonlySet<string> = new Set(COUNCIL_OUTCOMES);

/** Whether the council on a message still works or waits. */
export function isOpenCouncil(
  reference: Pick<CouncilMessageReference, 'status'> | null | undefined,
): boolean {
  return reference ? !ENDED.has(reference.status) : false;
}

/**
 * Whether the message keeps the answer it has. A council that goes on from another one
 * writes into the same message, and takes its text over once it has decided itself, or has
 * finished with a decision, not before: stopped, failed or left without one, it leaves what
 * the person already had.
 */
export function keepsEarlierAnswer(council: {
  continuedFromRunId: string | null;
  answer: string | null;
  outcome: CouncilOutcome | null;
  tasks: ReadonlyArray<Pick<CouncilTask, 'kind' | 'status' | 'reused'>>;
}): boolean {
  if (council.continuedFromRunId === null) return false;
  if (council.answer === null) return true;
  // Finished, it may say again what an earlier council decided, now that it is checked.
  const finished = council.outcome === 'completed' || council.outcome === 'partial';
  return !council.tasks.some(
    (task) =>
      (task.kind === 'decide' || task.kind === 'correct') &&
      task.status === 'completed' &&
      (finished || !task.reused),
  );
}

/** What an answer's message keeps about its council, read from the council as it is now. */
export function councilReferenceFrom(run: CouncilRun): CouncilMessageReference {
  return {
    runId: run.id,
    status: run.outcome ?? (run.hold ? 'paused' : 'running'),
    agents: run.agents.length,
    startedAt: run.createdAt,
    ...(run.completedAt ? { endedAt: run.completedAt, activeSeconds: run.activeSeconds } : {}),
  };
}

/** Whether what the person writes can still reach the agents. The final answer is not written twice. */
export function canMessageCouncil(run: Pick<CouncilRun, 'outcome' | 'tasks'>): boolean {
  return (
    run.outcome === null &&
    !run.tasks.some(
      (task) =>
        task.kind === 'decide' && (task.status === 'in_progress' || task.status === 'completed'),
    )
  );
}

/** Whether the council goes on by itself now, so its state is worth asking for again. */
export function isCouncilMoving(run: Pick<CouncilRun, 'outcome' | 'hold'>): boolean {
  return run.outcome === null && run.hold === null;
}

export function isCouncilSettled(run: Pick<CouncilRun, 'outcome'>): boolean {
  return run.outcome !== null;
}
