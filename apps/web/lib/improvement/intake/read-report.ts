import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import type { PlatformCallRefusal, PlatformModelResult } from '../platform-model-call';
import {
  analyseReport,
  clearAnalysis,
  compareCandidates,
  COMPARED_MAX,
  offeredMatch,
  type AnalysedReport,
  type AnalystCall,
  type CandidateMatch,
} from './analyst';
import {
  applyVerdict,
  proposed,
  type AppliedVerdict,
  type VerdictApplication,
} from './apply-verdict';
import { findCandidates, readKnownComponents, type Candidate } from './candidates';
import type { SortedText, StoredReport } from './report-store';
import type { PreparedReport } from './report-text';

/** One reading of one report: from an earlier reading of the same words, or with the model. */

/** Below this the first call has no idea, and a stronger model would only guess for more money. */
const WORTH_COMPARING = 0.5;
const MODEL_KEY_MAX = 120;
const PROMPT_STAMP_MAX = 200;

const REFUSED: Readonly<Record<PlatformCallRefusal, string>> = {
  no_route:
    'No model may read this report now under the privacy and workspace rules of the account that sent it.',
  prompt_rejected: 'The report holds something shaped like a secret, so no model was sent it.',
  aborted: 'Reading the report took too long.',
  timeout: 'The model did not answer in time.',
  provider_error: 'The model did not answer.',
  invalid_output: 'The model answered in a form that could not be used.',
};

/** The model gave nothing to work with. The message is plain and may be shown to staff. */
export class ReadingFailedError extends Error {
  constructor(reason: PlatformCallRefusal) {
    super(REFUSED[reason]);
    this.name = 'ReadingFailedError';
  }
}

export interface ReadingFacts {
  readonly db: DatabaseAdapter;
  readonly report: StoredReport;
  readonly writtenAt: Date;
  /** How sure a match must be before the report joins a problem. */
  readonly threshold: number;
  /** A person asked for a new reading, so earlier ones of the same words are left aside. */
  readonly fresh: boolean;
}

export interface Reading extends ReadingFacts {
  readonly prepared: PreparedReport;
}

/** What the calls of one reading were charged, whether or not their answers were of use. */
export interface Spending {
  costMicrousd: number;
  readonly modelKeys: Set<string>;
  readonly promptStamps: Set<string>;
}

export function newSpending(): Spending {
  return { costMicrousd: 0, modelKeys: new Set(), promptStamps: new Set() };
}

function charge(spending: Spending, result: PlatformModelResult<unknown>): void {
  spending.costMicrousd += result.costMicrousd;
  if (!result.modelKey) return;
  spending.modelKeys.add(result.modelKey);
  spending.promptStamps.add(result.promptStamp);
}

const joined = (values: ReadonlySet<string>, max: number) =>
  [...values].join(', ').slice(0, max) || null;

type Sorted = Pick<
  VerdictApplication,
  'analysis' | 'match' | 'seenIssueIds' | 'newerFrom' | 'mayLookAgain'
>;

function apply(
  reading: ReadingFacts & { readonly prepared: Pick<PreparedReport, 'fingerprint'> },
  sorted: Sorted,
  spending: Spending | null,
): Promise<AppliedVerdict> {
  const { report } = reading;
  return applyVerdict(reading.db, {
    ...sorted,
    reportId: report.id,
    fingerprint: reading.prepared.fingerprint,
    trustSameText: !reading.fresh,
    fromAccount: report.fromAccount,
    facts: {
      surface: report.surface,
      appVersion: report.appVersion,
      releaseSha: report.releaseSha,
      writtenAt: reading.writtenAt,
    },
    threshold: reading.threshold,
    modelKey: spending ? joined(spending.modelKeys, MODEL_KEY_MAX) : null,
    promptStamp: spending ? joined(spending.promptStamps, PROMPT_STAMP_MAX) : null,
  });
}

/** The same words were sorted before: their outcome holds, and the verdict is made again from today's facts. */
export async function applyEarlierReading(
  reading: ReadingFacts & { readonly prepared: Pick<PreparedReport, 'fingerprint'> },
  earlier: SortedText,
): Promise<AppliedVerdict> {
  const [issue] = earlier.issueId
    ? await reading.db.query<{ title: string; components: string[] }>(
        'select title, components from public.improvement_issues where id = $1::uuid',
        [earlier.issueId],
      )
    : [];
  const analysis: AnalysedReport = {
    kind: earlier.kind ?? 'unclear',
    severity: earlier.severity ?? 'low',
    title: issue?.title ?? 'A report that says too little',
    observed: earlier.observed,
    expected: earlier.expected,
    reproduction: null,
    proposedByCustomer: earlier.proposedByCustomer,
    components: issue?.components ?? [],
    observations: [],
    enoughInformation: earlier.state === 'analyzed' && earlier.observed !== null,
    suspicious: earlier.suspicious,
  };
  return apply(
    reading,
    {
      analysis,
      match: earlier.issueId
        ? { target: { type: 'issue', issueId: earlier.issueId }, confidence: 1, sameCause: true }
        : null,
      seenIssueIds: [],
      newerFrom: new Date(),
      mayLookAgain: false,
    },
    null,
  );
}

/** Nothing readable was sent, which is an answer without asking a model. */
export function applyUnreadable(facts: ReadingFacts): Promise<AppliedVerdict> {
  const nothing: SortedText = {
    state: 'needs_information',
    kind: 'unclear',
    severity: 'low',
    observed: null,
    expected: null,
    proposedByCustomer: null,
    suspicious: false,
    issueId: null,
  };
  return applyEarlierReading({ ...facts, prepared: { fingerprint: '' } }, nothing);
}

/** The first pick and the best of the rest. */
function shortlist(match: CandidateMatch, offered: readonly Candidate[]): Candidate[] {
  const others = offered.filter((candidate) => candidate.ref !== match.candidate.ref);
  return [match.candidate, ...others].slice(0, COMPARED_MAX);
}

export async function readWithModel(
  reading: Reading,
  call: AnalystCall,
  spending: Spending,
): Promise<AppliedVerdict> {
  const { db, prepared, report, threshold } = reading;
  const [{ candidates, newerFrom }, knownComponents] = await Promise.all([
    findCandidates(db, prepared.searchText),
    readKnownComponents(db),
  ]);
  const first = await analyseReport(call, {
    report: prepared.forModel,
    candidates,
    knownComponents,
  });
  charge(spending, first);
  if (first.status === 'refused') throw new ReadingFailedError(first.reason);

  const analysis = clearAnalysis(first.value, prepared.forModel);
  /** Undefined when the comparison gave no answer: the first call's stands. */
  const compare = async (compared: readonly Candidate[], round: 'uncertain' | 'newer') => {
    const result = await compareCandidates(call, {
      analysis,
      app: report.surface,
      candidates: compared,
      round,
    });
    charge(spending, result);
    return result.status === 'ok' ? offeredMatch(result.value, compared) : undefined;
  };

  let match = offeredMatch(first.value, candidates);
  if (match && match.confidence >= WORTH_COMPARING && match.confidence < threshold) {
    const second = await compare(shortlist(match, candidates), 'uncertain');
    if (second !== undefined) match = second;
  }

  const seenIssueIds = candidates.flatMap((candidate) =>
    candidate.type === 'issue' ? [candidate.id] : [],
  );
  const sorted = { analysis, match: match && proposed(match.candidate, match), newerFrom };
  call.signal.throwIfAborted();
  const applied = await apply(reading, { ...sorted, seenIssueIds, mayLookAgain: true }, spending);
  if (applied.status !== 'look_again') return applied;

  const newer = await compare(applied.candidates, 'newer');
  call.signal.throwIfAborted();
  return apply(
    reading,
    {
      ...sorted,
      match:
        newer && newer.confidence >= threshold ? proposed(newer.candidate, newer) : sorted.match,
      // What the model looked at and turned down is not taken for the same problem by its words.
      seenIssueIds:
        newer === undefined
          ? seenIssueIds
          : [...seenIssueIds, ...applied.candidates.map((candidate) => candidate.id)],
      mayLookAgain: false,
    },
    spending,
  );
}
