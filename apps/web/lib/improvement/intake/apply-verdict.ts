import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  improvementIssueRef,
  type ImprovementHistoryKind,
  type ImprovementIssueKind,
  type ImprovementReleaseState,
  type ImprovementSurface,
  type ImprovementVerdict,
} from '@agiworkforce/cloud-contracts/improvement';

import { pauseAreasOfIssue } from '../delivery/areas';
import {
  absorbSurfaces,
  canonicalIssueId,
  createIssue,
  ENGINE_ACTOR,
  ImprovementIssueNotFoundError,
  lockIssue,
  recordIssueEvent,
  transitionIssue,
  type IssueRecord,
} from '../issue-service';
import type { AnalysedReport } from './analyst';
import {
  findUnseenIssues,
  type Candidate,
  type HistoryCandidate,
  type IssueCandidate,
} from './candidates';
import { findSortedText, writeResult } from './report-store';
import {
  decideVerdict,
  RELATED_CONFIDENCE,
  startsIssue,
  type Verdict,
  type VerdictMatch,
  type VerdictRelease,
  type VerdictReport,
} from './verdict';

/**
 * Writes what a report means: the report's own row and the change to the problem it belongs
 * to, together or not at all. Every new problem is made under one lock, and the problems are
 * searched again inside it, so two reports of the same new fault read at the same moment
 * end in one problem.
 */

export const ISSUE_MATCH_LOCK = 'improvement:match-or-create';
/** With no second look to spend, only a title this close is taken for the same problem. */
const SAME_TITLE = 0.6;
const LOOK_AGAIN_MAX = 3;

/** Kinds an investigator can work on. A wish waits for a person, and so does what nobody could name. */
const WAITS_FOR_A_PERSON: ReadonlySet<ImprovementIssueKind> = new Set([
  'feature_request',
  'unclear',
]);

export async function lockIssueCreation(tx: DatabaseAdapter): Promise<void> {
  await tx.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [ISSUE_MATCH_LOCK]);
}

export function needsInvestigation(kind: ImprovementIssueKind, suspicious: boolean): boolean {
  return !suspicious && !WAITS_FOR_A_PERSON.has(kind);
}

export interface ProposedMatch {
  readonly target:
    | { readonly type: 'issue'; readonly issueId: string }
    | { readonly type: 'history'; readonly record: HistoryCandidate };
  readonly confidence: number;
  readonly sameCause: boolean;
}

export function proposed(
  candidate: Candidate,
  strength: { confidence: number; sameCause: boolean },
): ProposedMatch {
  return {
    target:
      candidate.type === 'issue'
        ? { type: 'issue', issueId: candidate.id }
        : { type: 'history', record: candidate },
    confidence: strength.confidence,
    sameCause: strength.sameCause,
  };
}

export interface VerdictApplication {
  readonly reportId: string;
  readonly fingerprint: string;
  /** False when a person asked for a fresh reading: the same words elsewhere then decide nothing. */
  readonly trustSameText: boolean;
  readonly fromAccount: boolean;
  readonly facts: Pick<VerdictReport, 'surface' | 'appVersion' | 'releaseSha' | 'writtenAt'>;
  readonly analysis: AnalysedReport;
  readonly match: ProposedMatch | null;
  readonly threshold: number;
  readonly modelKey: string | null;
  readonly promptStamp: string | null;
  readonly seenIssueIds: readonly string[];
  readonly newerFrom: Date;
  /** Whether the caller can still have a model compare what turns up under the lock. */
  readonly mayLookAgain: boolean;
}

export interface SecurityAlert {
  readonly issueRef: string;
  readonly critical: boolean;
}

export type AppliedVerdict =
  | {
      readonly status: 'applied';
      readonly verdict: ImprovementVerdict;
      readonly issueId: string | null;
      /** To be sent once the transaction holds. */
      readonly alert: SecurityAlert | null;
    }
  | { readonly status: 'look_again'; readonly candidates: readonly IssueCandidate[] }
  /** The report was settled or removed while it was being read. */
  | { readonly status: 'stale' };

interface MergedFix {
  readonly releases: VerdictRelease[];
}

async function readNewestMergedFix(
  tx: DatabaseAdapter,
  issueId: string,
): Promise<MergedFix | null> {
  const rows = await tx.query<{
    surface: ImprovementSurface | null;
    state: ImprovementReleaseState | null;
    version: string | null;
    commit_sha: string | null;
    released_at: Date | string | null;
  }>(
    `select r.surface, r.state, r.version, r.commit_sha, r.released_at
       from (select id from public.improvement_fixes
              where issue_id = $1::uuid and state = 'merged'
              order by merged_at desc, id limit 1) f
       left join public.improvement_fix_releases r on r.fix_id = f.id`,
    [issueId],
  );
  if (rows.length === 0) return null;
  return {
    releases: rows.flatMap((row) =>
      row.surface && row.state
        ? [
            {
              surface: row.surface,
              state: row.state,
              version: row.version,
              commitSha: row.commit_sha,
              releasedAt: row.released_at ? new Date(row.released_at) : null,
            },
          ]
        : [],
    ),
  };
}

interface FoundIssue {
  readonly issue: IssueRecord;
  readonly fix: MergedFix | null;
  readonly match: VerdictMatch;
}

/** The matched problem as it is now, read through a merge and locked. Null when it is gone. */
export async function readMatchedIssue(
  tx: DatabaseAdapter,
  issueId: string,
  strength: { confidence: number; sameCause: boolean },
): Promise<FoundIssue | null> {
  let issue: IssueRecord;
  try {
    issue = await lockIssue(tx, await canonicalIssueId(tx, issueId));
  } catch (error) {
    if (error instanceof ImprovementIssueNotFoundError) return null;
    throw error;
  }
  const [row] = await tx.query<{ status_changed_at: Date | string }>(
    'select status_changed_at from public.improvement_issues where id = $1::uuid',
    [issue.id],
  );
  const fix = await readNewestMergedFix(tx, issue.id);
  return {
    issue,
    fix,
    match: {
      ...strength,
      type: 'issue',
      issue: {
        status: issue.status,
        surfaces: issue.surfaces,
        statusChangedAt: new Date(row!.status_changed_at),
        releases: fix?.releases ?? null,
      },
    },
  };
}

/** The problem an earlier report about the same repository record started. */
async function issueOfRecord(
  tx: DatabaseAdapter,
  record: { kind: ImprovementHistoryKind; ref: string },
): Promise<string | null> {
  const [row] = await tx.query<{ issue_id: string }>(
    `select issue_id from public.improvement_issue_events
      where kind = 'history_matched' and detail @> $1::jsonb
      order by id desc limit 1`,
    [JSON.stringify({ recordKind: record.kind, recordRef: record.ref })],
  );
  return row?.issue_id ?? null;
}

interface Resolved {
  readonly found: FoundIssue | null;
  readonly record: HistoryCandidate | null;
  readonly match: VerdictMatch | null;
}

const NOTHING_MATCHED: Resolved = { found: null, record: null, match: null };

async function resolveMatch(tx: DatabaseAdapter, match: ProposedMatch | null): Promise<Resolved> {
  if (!match) return NOTHING_MATCHED;
  const strength = { confidence: match.confidence, sameCause: match.sameCause };
  const record = match.target.type === 'history' ? match.target.record : null;
  const issueId =
    match.target.type === 'issue'
      ? match.target.issueId
      : await issueOfRecord(tx, {
          kind: match.target.record.kind,
          ref: match.target.record.recordRef,
        });
  const found = issueId ? await readMatchedIssue(tx, issueId, strength) : null;
  if (found) return { found, record: null, match: found.match };
  if (!record) return NOTHING_MATCHED;
  return {
    found: null,
    record,
    match: {
      ...strength,
      type: 'history',
      record: {
        state: record.state,
        releasedOn: record.releasedOn,
        occurredAt: record.occurredAt,
      },
    },
  };
}

function alertFor(issue: IssueRecord, suspicious: boolean): SecurityAlert | null {
  return issue.kind === 'security'
    ? {
        issueRef: improvementIssueRef(issue.number),
        critical: !suspicious && issue.severity === 'critical',
      }
    : null;
}

const RECORD_NAME: Readonly<Record<ImprovementHistoryKind, string>> = {
  known_flaw: 'known flaw',
  github_issue: 'GitHub issue',
  pull_request: 'pull request',
  commit: 'commit',
  release_note: 'release note',
};

async function startIssue(
  tx: DatabaseAdapter,
  input: VerdictApplication,
  decided: Verdict,
  resolved: Resolved,
): Promise<IssueRecord> {
  const { analysis, facts } = input;
  const cameBack = decided.verdict === 'regression' && analysis.kind === 'bug';
  const issue = await createIssue(
    tx,
    {
      title: analysis.title,
      kind: cameBack ? 'regression' : analysis.kind,
      severity: analysis.severity,
      problem: analysis.observed ?? analysis.title,
      expected: analysis.expected,
      reproduction: analysis.reproduction,
      surfaces: [facts.surface],
      // Parts and observations are handed to an engineering agent as they are.
      components: analysis.suspicious ? [] : analysis.components,
      observations: analysis.suspicious ? [] : analysis.observations,
    },
    ENGINE_ACTOR,
  );

  const { found, record } = resolved;
  if (found) {
    for (const [from, to] of [
      [issue, found.issue],
      [found.issue, issue],
    ] as const) {
      await recordIssueEvent(tx, {
        issueId: from.id,
        kind: 'related',
        actor: ENGINE_ACTOR,
        note: `${decided.reason} See ${improvementIssueRef(to.number)}.`,
        detail: { issueId: to.id, issueNumber: to.number },
      });
    }
  }
  if (record) {
    await recordIssueEvent(tx, {
      issueId: issue.id,
      kind: 'history_matched',
      actor: ENGINE_ACTOR,
      note: `${decided.reason} (${RECORD_NAME[record.kind]} ${record.recordRef})`,
      detail: { recordKind: record.kind, recordRef: record.recordRef },
    });
    if (decided.verdict === 'fixed_and_deployed') {
      return transitionIssue(tx, {
        issueId: issue.id,
        to: 'already_resolved',
        actor: ENGINE_ACTOR,
        note: decided.reason,
        resolution: `Changed by ${RECORD_NAME[record.kind]} ${record.recordRef}.`,
      });
    }
  }
  if (!needsInvestigation(issue.kind, analysis.suspicious)) return issue;
  return transitionIssue(tx, {
    issueId: issue.id,
    to: 'awaiting_investigation',
    actor: ENGINE_ACTOR,
  });
}

async function joinIssue(
  tx: DatabaseAdapter,
  input: VerdictApplication,
  decided: Verdict,
  found: FoundIssue,
): Promise<{ issue: IssueRecord; reopened: boolean }> {
  const { analysis, facts } = input;
  // What a suspicious report names is not handed on: an agent may be working on this problem.
  if (!analysis.suspicious) {
    await absorbSurfaces(
      tx,
      found.issue.id,
      facts.surface === 'other' ? [] : [facts.surface],
      analysis.components,
      analysis.observations,
    );
  }
  const reopens = decided.verdict === 'regression' && !analysis.suspicious;
  await recordIssueEvent(tx, {
    issueId: found.issue.id,
    kind: 'report_joined',
    actor: ENGINE_ACTOR,
    note:
      decided.verdict === 'regression' && !reopens
        ? `${decided.reason} The report tries to direct an agent, so a person decides whether to reopen this.`
        : decided.reason,
    detail: { reportId: input.reportId, verdict: decided.verdict, surface: facts.surface },
  });
  if (!reopens) return { issue: found.issue, reopened: false };

  const issue = await transitionIssue(tx, {
    issueId: found.issue.id,
    to: 'reopened',
    actor: ENGINE_ACTOR,
    note: decided.reason,
    detail: { reportId: input.reportId, surface: facts.surface, appVersion: facts.appVersion },
  });
  // Stopping an area holds back everybody's fixes, so it takes somebody we could ask.
  if (found.fix && input.fromAccount) {
    await pauseAreasOfIssue(tx, {
      issue,
      reason: `A fix for ${improvementIssueRef(issue.number)} came back.`,
      actor: ENGINE_ACTOR,
    });
  }
  return { issue, reopened: true };
}

/** What turned up under the lock for a report that would start a problem of its own. */
async function lookUnderLock(
  tx: DatabaseAdapter,
  input: VerdictApplication,
  resolved: Resolved,
): Promise<
  | { readonly kind: 'nothing' }
  | { readonly kind: 'same'; readonly match: ProposedMatch }
  | { readonly kind: 'unsure'; readonly candidates: readonly IssueCandidate[] }
> {
  const certain = (issueId: string) => ({
    kind: 'same' as const,
    match: { target: { type: 'issue' as const, issueId }, confidence: 1, sameCause: true },
  });
  if (input.trustSameText && !resolved.found) {
    const same = await findSortedText(tx, {
      fingerprint: input.fingerprint,
      exceptReportId: input.reportId,
    });
    if (same?.issueId) return certain(same.issueId);
  }
  const unseen = await findUnseenIssues(tx, {
    title: input.analysis.title,
    observed: input.analysis.observed ?? input.analysis.title,
    seenIssueIds: resolved.found
      ? [...input.seenIssueIds, resolved.found.issue.id]
      : input.seenIssueIds,
    newerFrom: input.newerFrom,
    limit: LOOK_AGAIN_MAX,
  });
  if (unseen.length === 0) return { kind: 'nothing' };
  if (input.mayLookAgain) return { kind: 'unsure', candidates: unseen };
  const [closest] = [...unseen].sort((left, right) => right.titleLikeness - left.titleLikeness);
  return closest && closest.titleLikeness >= SAME_TITLE ? certain(closest.id) : { kind: 'nothing' };
}

/** A match that is certain enough to join, or close enough to compare with another app's problem. */
function worthReading({ match, threshold }: VerdictApplication): ProposedMatch | null {
  if (!match) return null;
  const from = match.target.type === 'issue' ? Math.min(RELATED_CONFIDENCE, threshold) : threshold;
  return match.confidence >= from ? match : null;
}

export async function applyVerdict(
  db: DatabaseAdapter,
  input: VerdictApplication,
): Promise<AppliedVerdict> {
  const { analysis, facts } = input;
  const report: VerdictReport = {
    ...facts,
    kind: analysis.kind,
    enoughInformation: analysis.enoughInformation,
  };
  return db.transaction(async (tx) => {
    await lockIssueCreation(tx);
    const [row] = await tx.query<{ state: string }>(
      'select state from public.improvement_reports where id = $1::uuid for update',
      [input.reportId],
    );
    if (row?.state !== 'pending') return { status: 'stale' };

    let resolved = await resolveMatch(tx, worthReading(input));
    let decided = decideVerdict({ report, match: resolved.match, threshold: input.threshold });
    // Below the threshold only another app's problem is linked; any other guess names nothing.
    if (
      resolved.match &&
      resolved.match.confidence < input.threshold &&
      decided.verdict !== 'other_surface'
    ) {
      resolved = NOTHING_MATCHED;
    }
    if (startsIssue(decided.verdict, resolved.match?.type ?? null)) {
      const seen = await lookUnderLock(tx, input, resolved);
      if (seen.kind === 'unsure') return { status: 'look_again', candidates: seen.candidates };
      if (seen.kind === 'same') {
        resolved = await resolveMatch(tx, seen.match);
        decided = decideVerdict({ report, match: resolved.match, threshold: input.threshold });
      }
    }

    let issue: IssueRecord | null = null;
    let alert: SecurityAlert | null = null;
    if (startsIssue(decided.verdict, resolved.match?.type ?? null)) {
      issue = await startIssue(tx, input, decided, resolved);
      alert = alertFor(issue, analysis.suspicious);
    } else if (resolved.found && decided.verdict !== 'unclassified') {
      const joined = await joinIssue(tx, input, decided, resolved.found);
      issue = joined.issue;
      if (joined.reopened) alert = alertFor(issue, analysis.suspicious);
    }

    await writeResult(tx, {
      reportId: input.reportId,
      state: decided.verdict === 'unclassified' ? 'needs_information' : 'analyzed',
      kind: analysis.kind,
      severity: analysis.severity,
      confidence: (resolved.match ?? input.match)?.confidence ?? null,
      observed: analysis.observed,
      expected: analysis.expected,
      proposedByCustomer: analysis.proposedByCustomer,
      verdict: decided.verdict,
      verdictReason: decided.reason,
      issueId: issue?.id ?? null,
      suspicious: analysis.suspicious,
      modelKey: input.modelKey,
      promptStamp: input.promptStamp,
    });
    return { status: 'applied', verdict: decided.verdict, issueId: issue?.id ?? null, alert };
  });
}
