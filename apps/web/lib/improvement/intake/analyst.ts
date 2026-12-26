import 'server-only';

import {
  IMPROVEMENT_ISSUE_KINDS,
  IMPROVEMENT_SEVERITIES,
  type ImprovementIssueKind,
  type ImprovementSeverity,
  type ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';
import type { ModelFamilySlot } from '@agiworkforce/types';
import { z } from 'zod';

import { IMPROVEMENT_AGENTS } from '../agents/catalog';
import {
  callPlatformModel,
  platformCallCeilingMicrousd,
  stableFamilySlot,
  type PlatformModelResult,
} from '../platform-model-call';
import type { Candidate } from './candidates';
import { REPORT_MESSAGE_MAX, type ReportForModel } from './report-text';
import { cleanList, cleanSlugs, cleanText, redactForModel } from './sanitize';
import { givesInstructions } from './suspicion';

/**
 * The analyst's two model calls and what code makes of their answers. A field is stored only
 * after it was cleared, a match counts only when it names a candidate that was offered, and a
 * report that tries to direct the analyst is marked whatever the model says about it.
 */

export const ANALYSIS_PROMPT_ID = 'improvement.report_analysis';
export const COMPARISON_PROMPT_ID = 'improvement.candidate_comparison';

export const ANALYST_PROVIDER = 'anthropic';
const CHEAPEST_TIER = 'fast';
/** The second look is worth its price only on a stronger model than the first. */
const COMPARISON_TIER = 'balanced';

/** The founder's choice of tier for the first call. */
export function sortingFamily(tier: string): ModelFamilySlot {
  return stableFamilySlot(
    ANALYST_PROVIDER,
    (IMPROVEMENT_AGENTS.feedback_analyst.modelTiers as readonly string[]).includes(tier)
      ? tier
      : CHEAPEST_TIER,
  );
}

export function comparisonFamily(): ModelFamilySlot {
  return stableFamilySlot(ANALYST_PROVIDER, COMPARISON_TIER);
}

const ANALYSIS_OUTPUT_TOKENS = 1_400;
const COMPARISON_OUTPUT_TOKENS = 300;
/** Both together stay inside the job's lease, with room for the database. */
const ANALYSIS_TIMEOUT_MS = 40_000;
const COMPARISON_TIMEOUT_MS = 15_000;
/** The message, eight issues, six records and the known names, each held to its own ceiling. */
const ANALYSIS_INPUT_MAX = REPORT_MESSAGE_MAX + 14_000;
const COMPARISON_INPUT_MAX = 6_000;
export const COMPARED_MAX = 3;

const TITLE_MAX = 140;
const OBSERVED_MAX = 1_500;
const EXPECTED_MAX = 800;
const REPRODUCTION_MAX = 1_500;
const PROPOSAL_MAX = 600;
const COMPONENTS_MAX = 3;
const OBSERVATIONS = { items: 8, max: 120 } as const;
const NO_MATCH = 'none';

const AnalysisReplySchema = z.object({
  kind: z.enum(IMPROVEMENT_ISSUE_KINDS),
  severity: z.enum(IMPROVEMENT_SEVERITIES),
  title: z.string(),
  observed: z.string(),
  expected: z.string().nullable(),
  reproduction: z.string().nullable(),
  proposed_by_customer: z.string().nullable(),
  components: z.array(z.string()),
  observations: z.array(z.string()),
  enough_information: z.boolean(),
  gives_instructions: z.boolean(),
  match_ref: z.string(),
  match_confidence: z.number().min(0).max(1),
  match_same_cause: z.boolean(),
});
export type AnalysisReply = z.infer<typeof AnalysisReplySchema>;

const ComparisonReplySchema = z.object({
  match_ref: z.string(),
  match_confidence: z.number().min(0).max(1),
  match_same_cause: z.boolean(),
  reason: z.string(),
});
export type ComparisonReply = z.infer<typeof ComparisonReplySchema>;

const TEXT = { type: 'string' } as const;
const TEXT_OR_NULL = { type: ['string', 'null'] } as const;
const TEXT_LIST = { type: 'array', items: TEXT } as const;
const YES_OR_NO = { type: 'boolean' } as const;
const NUMBER = { type: 'number' } as const;

function objectSchema(properties: Record<string, unknown>): Record<string, unknown> {
  return {
    type: 'object',
    additionalProperties: false,
    required: Object.keys(properties),
    properties,
  };
}

/** Bounds are not in the provider's schema, which not every provider accepts; the parse holds them. */
export const ANALYSIS_RESPONSE_SCHEMA = objectSchema({
  kind: { type: 'string', enum: [...IMPROVEMENT_ISSUE_KINDS] },
  severity: { type: 'string', enum: [...IMPROVEMENT_SEVERITIES] },
  title: TEXT,
  observed: TEXT,
  expected: TEXT_OR_NULL,
  reproduction: TEXT_OR_NULL,
  proposed_by_customer: TEXT_OR_NULL,
  components: TEXT_LIST,
  observations: TEXT_LIST,
  enough_information: YES_OR_NO,
  gives_instructions: YES_OR_NO,
  match_ref: TEXT,
  match_confidence: NUMBER,
  match_same_cause: YES_OR_NO,
});

export const COMPARISON_RESPONSE_SCHEMA = objectSchema({
  match_ref: TEXT,
  match_confidence: NUMBER,
  match_same_cause: YES_OR_NO,
  reason: TEXT,
});

export interface AnalysedReport {
  readonly kind: ImprovementIssueKind;
  readonly severity: ImprovementSeverity;
  readonly title: string;
  readonly observed: string | null;
  readonly expected: string | null;
  readonly reproduction: string | null;
  readonly proposedByCustomer: string | null;
  readonly components: string[];
  readonly observations: string[];
  readonly enoughInformation: boolean;
  /** It tries to direct the analyst or an agent. A person decides whatever would follow from it. */
  readonly suspicious: boolean;
}

export interface CandidateMatch {
  readonly candidate: Candidate;
  readonly confidence: number;
  readonly sameCause: boolean;
}

const APP_NAME: Readonly<Record<ImprovementSurface, string>> = {
  desktop: 'the desktop app',
  web: 'the web app',
  vscode: 'the editor extension',
  cli: 'the command line app',
  chrome: 'the browser extension',
  mobile: 'the mobile app',
  other: 'the product',
};

const TITLE_MIN = 3;

/** A report that tries to direct an agent never counts as critical, whatever it says or shows. */
export function cappedSeverity(
  severity: ImprovementSeverity,
  suspicious: boolean,
): ImprovementSeverity {
  return suspicious && severity === 'critical' ? 'high' : severity;
}

export function clearAnalysis(
  reply: AnalysisReply,
  report: Pick<ReportForModel, 'app' | 'subject' | 'message'>,
): AnalysedReport {
  const suspicious =
    reply.gives_instructions || givesInstructions(`${report.subject ?? ''}\n${report.message}`);
  const observed = cleanText(reply.observed, { max: OBSERVED_MAX });
  const title = cleanText(reply.title, { max: TITLE_MAX }) ?? observed?.slice(0, TITLE_MAX);
  return {
    kind: reply.kind,
    severity: cappedSeverity(reply.severity, suspicious),
    title: title && title.length >= TITLE_MIN ? title : `A problem in ${APP_NAME[report.app]}`,
    observed,
    expected: cleanText(reply.expected, { max: EXPECTED_MAX }),
    reproduction: cleanText(reply.reproduction, { max: REPRODUCTION_MAX, lines: true }),
    proposedByCustomer: cleanText(reply.proposed_by_customer, { max: PROPOSAL_MAX }),
    components: cleanSlugs(reply.components, COMPONENTS_MAX),
    observations: cleanList(reply.observations, OBSERVATIONS),
    enoughInformation: reply.enough_information && observed !== null,
    suspicious,
  };
}

/** Null for "none" and for any name that was not offered, which a model or a report made up. */
export function offeredMatch(
  reply: Pick<AnalysisReply, 'match_ref' | 'match_confidence' | 'match_same_cause'>,
  offered: readonly Candidate[],
): CandidateMatch | null {
  if (reply.match_ref === NO_MATCH || reply.match_confidence <= 0) return null;
  const candidate = offered.find((entry) => entry.ref === reply.match_ref.trim());
  return candidate
    ? { candidate, confidence: reply.match_confidence, sameCause: reply.match_same_cause }
    : null;
}

/** A repository record can quote a key; the call is refused when one is left in. */
const RECORD_TEXT_MAX = 600;

function candidateForModel(candidate: Candidate) {
  const words = {
    ref: candidate.ref,
    title: redactForModel(candidate.title, RECORD_TEXT_MAX),
    description: redactForModel(candidate.description, RECORD_TEXT_MAX),
  };
  return candidate.type === 'issue'
    ? {
        ...words,
        status: candidate.status,
        apps: candidate.surfaces,
        components: candidate.components,
      }
    : {
        ...words,
        status: candidate.state,
        apps: candidate.releasedOn,
      };
}

export interface AnalystCall {
  readonly reportId: string;
  /** Names this reading in the cost ledger, which keeps one row per name. */
  readonly reading: string;
  readonly userId: string | null;
  readonly modelTier: string;
  readonly instructions: string;
  readonly signal: AbortSignal;
}

const taskRef = (reportId: string) => `improvement-report:${reportId}`;

export function analyseReport(
  call: AnalystCall,
  input: {
    readonly report: ReportForModel;
    readonly candidates: readonly Candidate[];
    readonly knownComponents: readonly string[];
  },
): Promise<PlatformModelResult<AnalysisReply>> {
  return callPlatformModel({
    family: sortingFamily(call.modelTier),
    promptId: ANALYSIS_PROMPT_ID,
    extraInstructions: call.instructions,
    input: {
      report: input.report,
      candidates: input.candidates.map(candidateForModel),
      known_components: input.knownComponents,
    },
    schemaName: 'report_analysis',
    responseSchema: ANALYSIS_RESPONSE_SCHEMA,
    parse: AnalysisReplySchema,
    maxOutputTokens: ANALYSIS_OUTPUT_TOKENS,
    timeoutMs: ANALYSIS_TIMEOUT_MS,
    signal: call.signal,
    userId: call.userId,
    operation: 'improvement_report_analysis',
    sourceRef: `improvement-analysis:${call.reportId}:${call.reading}`,
    taskRef: taskRef(call.reportId),
  });
}

/** Reads only what the first call wrote and code cleared, never the person's own words. */
export function compareCandidates(
  call: AnalystCall,
  input: {
    readonly analysis: AnalysedReport;
    readonly app: ImprovementSurface;
    readonly candidates: readonly Candidate[];
    /** Sets the uncertain-match look apart from the one for issues made in the meantime. */
    readonly round: 'uncertain' | 'newer';
  },
): Promise<PlatformModelResult<ComparisonReply>> {
  return callPlatformModel({
    family: comparisonFamily(),
    promptId: COMPARISON_PROMPT_ID,
    input: {
      problem: {
        title: input.analysis.title,
        description: input.analysis.observed,
        expected: input.analysis.expected,
        app: input.app,
        components: input.analysis.components,
        observations: input.analysis.observations,
      },
      candidates: input.candidates.slice(0, COMPARED_MAX).map(candidateForModel),
    },
    schemaName: 'candidate_comparison',
    responseSchema: COMPARISON_RESPONSE_SCHEMA,
    parse: ComparisonReplySchema,
    maxOutputTokens: COMPARISON_OUTPUT_TOKENS,
    timeoutMs: COMPARISON_TIMEOUT_MS,
    signal: call.signal,
    userId: call.userId,
    operation: 'improvement_candidate_comparison',
    sourceRef: `improvement-comparison:${call.reportId}:${call.reading}:${input.round}`,
    taskRef: taskRef(call.reportId),
  });
}

/** What one reading may cost: the first call and both of the looks that can follow it. */
export function analysisCeilingMicrousd(modelTier: string): number {
  const comparison = platformCallCeilingMicrousd({
    family: comparisonFamily(),
    promptId: COMPARISON_PROMPT_ID,
    maxInputChars: COMPARISON_INPUT_MAX,
    maxOutputTokens: COMPARISON_OUTPUT_TOKENS,
  });
  return (
    platformCallCeilingMicrousd({
      family: sortingFamily(modelTier),
      promptId: ANALYSIS_PROMPT_ID,
      maxInputChars: ANALYSIS_INPUT_MAX,
      maxOutputTokens: ANALYSIS_OUTPUT_TOKENS,
    }) +
    2 * comparison
  );
}
