import type {
  ImprovementIssueKind,
  ImprovementIssueStatus,
  ImprovementReleaseState,
  ImprovementSurface,
  ImprovementVerdict,
  RunnerHistoryEntry,
} from '@agiworkforce/cloud-contracts/improvement';

import { releaseReaching } from '../delivery/surfaces';
import { compareVersions } from './version';

/**
 * How a report relates to what is known, decided from stored facts alone (the table in
 * docs/specs/product-improvement-engine/README.md). The model only proposed which record the
 * report is about and how sure it is.
 */

export interface VerdictReport {
  readonly kind: ImprovementIssueKind;
  readonly surface: ImprovementSurface;
  readonly appVersion: string | null;
  /** The web deployment that answered the report. */
  readonly releaseSha: string | null;
  readonly writtenAt: Date;
  readonly enoughInformation: boolean;
}

export interface VerdictRelease {
  readonly surface: ImprovementSurface;
  readonly state: ImprovementReleaseState;
  readonly version: string | null;
  readonly commitSha: string | null;
  /** When a build with the fix was first seen serving this app. */
  readonly releasedAt: Date | null;
}

export interface VerdictIssue {
  readonly status: ImprovementIssueStatus;
  readonly surfaces: readonly ImprovementSurface[];
  readonly statusChangedAt: Date;
  /** The apps the newest merged fix is meant for, or null when nothing was merged. */
  readonly releases: readonly VerdictRelease[] | null;
}

export interface VerdictHistory {
  readonly state: RunnerHistoryEntry['state'];
  readonly releasedOn: readonly ImprovementSurface[];
  readonly occurredAt: Date | null;
}

interface MatchStrength {
  readonly confidence: number;
  readonly sameCause: boolean;
}

export type VerdictMatch = MatchStrength &
  (
    | { readonly type: 'issue'; readonly issue: VerdictIssue }
    | { readonly type: 'history'; readonly record: VerdictHistory }
  );

export interface VerdictInput {
  readonly report: VerdictReport;
  readonly match: VerdictMatch | null;
  /** How sure the analyst must be before a report joins a problem. */
  readonly threshold: number;
}

export interface Verdict {
  readonly verdict: ImprovementVerdict;
  /** Shown to staff. Fixed words and versions only, never the report's. */
  readonly reason: string;
}

/** From here on a likeness to another app's problem is worth a note, though never a merge. */
export const RELATED_CONFIDENCE = 0.5;

type FixState = 'holds' | 'lacks' | 'unknown';

/** Statuses that say a change was made, so whether the reporter has it decides the answer. */
const DELIVERED: ReadonlySet<ImprovementIssueStatus> = new Set([
  'merged',
  'awaiting_deployment',
  'deployed',
  'monitoring',
  'resolved',
  'already_resolved',
]);

function sameCommit(left: string | null, right: string | null): boolean {
  if (!left || !right) return false;
  return left.length <= right.length ? right.startsWith(left) : left.startsWith(right);
}

/** Whether the app the report came from already held the fix when it was written. */
function reporterHoldsFix(report: VerdictReport, release: VerdictRelease): FixState {
  // Asked of the release and not of the app: a web release reaches the desktop app as well.
  if (release.surface === 'web') {
    if (sameCommit(report.releaseSha, release.commitSha)) return 'holds';
    if (!release.releasedAt) return 'unknown';
    return report.writtenAt >= release.releasedAt ? 'holds' : 'lacks';
  }
  const order = compareVersions(report.appVersion, release.version);
  if (order !== null) return order >= 0 ? 'holds' : 'lacks';
  // An unreadable version still cannot hold a fix that no build had yet.
  return release.releasedAt && report.writtenAt < release.releasedAt ? 'lacks' : 'unknown';
}

const FOUND = {
  tooLittle: 'The report does not say enough to tell what went wrong.',
  notSure: 'No known problem matches with enough certainty.',
  wish: 'A request for something the product does not do yet.',
  otherCause: 'It looks like a known problem and most likely has another cause.',
  open: 'An open problem already covers it.',
  notPlanned: 'It matches a problem a person decided not to change.',
  beforeClosing: 'It was written before the problem was closed.',
  closedWithoutProof: 'The problem was closed without a fix on record, and it was reported again.',
  otherApp: 'The same symptom on an app the known problem does not cover.',
  perhapsOtherApp: 'Perhaps the same symptom as a known problem of another app.',
  fixMissesApp: 'The fix for the known problem was not made for this app.',
  waiting: 'The fix is merged and has not reached this app yet.',
  rolledBack: 'The fix was taken back from this app.',
  older: 'The fix is live, and the app the report came from is older than it.',
  holds: 'The fix is live, and the app the report came from already has it.',
  unknownVersion: 'The fix is live, and the report does not say which version it came from.',
  alreadyThere: 'What is asked for is already live on this app.',
  recordOpen: 'The repository already has an open record of it.',
  recordClosed: 'The repository has a closed record of it and none of a change that went live.',
  recordWaiting: 'A change for it is merged and has not reached this app yet.',
  recordOlder: 'A change for it is live, and the report was written before that change.',
  recordLive: 'A change for it is live on this app, and it was reported after that change.',
} as const;

function verdict(name: ImprovementVerdict, reason: string): Verdict {
  return { verdict: name, reason };
}

function ofRelease(report: VerdictReport, release: VerdictRelease): Verdict {
  if (release.state === 'rolled_back') return verdict('fix_not_deployed', FOUND.rolledBack);
  if (release.state === 'waiting') return verdict('fix_not_deployed', FOUND.waiting);
  switch (reporterHoldsFix(report, release)) {
    case 'holds':
      return verdict('regression', FOUND.holds);
    case 'lacks':
      return verdict('fixed_and_deployed', FOUND.older);
    case 'unknown':
      return verdict('regression', FOUND.unknownVersion);
  }
}

/** For a report that does not name its app, every app the fix is for speaks at once. */
function ofUnknownApp(report: VerdictReport, releases: readonly VerdictRelease[]): Verdict {
  const missing = releases.find((release) => release.state !== 'released');
  if (missing || releases.length === 0) return verdict('fix_not_deployed', FOUND.waiting);
  const beforeAll = releases.every(
    (release) => release.releasedAt !== null && report.writtenAt < release.releasedAt,
  );
  return beforeAll
    ? verdict('fixed_and_deployed', FOUND.older)
    : verdict('regression', FOUND.unknownVersion);
}

function ofDelivered(report: VerdictReport, issue: VerdictIssue): Verdict {
  if (issue.releases === null) {
    if (issue.status === 'merged' || issue.status === 'awaiting_deployment') {
      return verdict('fix_not_deployed', FOUND.waiting);
    }
    return report.writtenAt < issue.statusChangedAt
      ? verdict('duplicate_open', FOUND.beforeClosing)
      : verdict('regression', FOUND.closedWithoutProof);
  }
  if (report.surface === 'other') return ofUnknownApp(report, issue.releases);
  const release = releaseReaching(report.surface, issue.releases);
  return release ? ofRelease(report, release) : verdict('other_surface', FOUND.fixMissesApp);
}

function isElsewhere(report: VerdictReport, issue: VerdictIssue): boolean {
  return report.surface !== 'other' && !issue.surfaces.includes(report.surface);
}

function ofIssue(report: VerdictReport, match: MatchStrength, issue: VerdictIssue): Verdict {
  if (!match.sameCause) {
    if (report.kind === 'feature_request') return verdict('feature_request', FOUND.wish);
    return isElsewhere(report, issue)
      ? verdict('other_surface', FOUND.otherApp)
      : verdict('new_problem', FOUND.otherCause);
  }
  if (issue.status === 'not_planned') return verdict('duplicate_open', FOUND.notPlanned);
  if (!DELIVERED.has(issue.status)) return verdict('duplicate_open', FOUND.open);

  const found = ofDelivered(report, issue);
  // A wish for something that exists is not a fault that came back, and it reopens nothing.
  if (report.kind === 'feature_request') {
    if (found.verdict === 'regression') {
      return verdict('fixed_and_deployed', FOUND.alreadyThere);
    }
    if (found.verdict === 'other_surface') return verdict('feature_request', FOUND.wish);
  }
  return found;
}

/**
 * A repository record says that a change exists and where its commit is live, and nothing of
 * the version that holds it. It can therefore show that a report came first, and never that
 * a person already has the change.
 */
function ofHistory(report: VerdictReport, record: VerdictHistory): Verdict {
  const fresh = report.kind === 'feature_request' ? 'feature_request' : 'new_problem';
  if (record.state === 'open') return verdict(fresh, FOUND.recordOpen);
  if (record.state === 'closed') return verdict(fresh, FOUND.recordClosed);
  const live =
    report.surface === 'other'
      ? record.releasedOn.length > 0
      : record.releasedOn.includes(report.surface);
  if (!live) return verdict('fix_not_deployed', FOUND.recordWaiting);
  if (record.occurredAt && report.writtenAt < record.occurredAt) {
    return verdict('fixed_and_deployed', FOUND.recordOlder);
  }
  return report.kind === 'feature_request'
    ? verdict('fixed_and_deployed', FOUND.alreadyThere)
    : verdict('regression', FOUND.recordLive);
}

function ofMatch(report: VerdictReport, match: VerdictMatch): Verdict {
  if (match.type === 'issue') return ofIssue(report, match, match.issue);
  if (match.sameCause) return ofHistory(report, match.record);
  return report.kind === 'feature_request'
    ? verdict('feature_request', FOUND.wish)
    : verdict('new_problem', FOUND.otherCause);
}

export function decideVerdict({ report, match, threshold }: VerdictInput): Verdict {
  if (!match || match.confidence < threshold) {
    if (!report.enoughInformation || report.kind === 'unclear') {
      return verdict('unclassified', FOUND.tooLittle);
    }
    if (report.kind === 'feature_request') return verdict('feature_request', FOUND.wish);
    // It starts a problem of its own either way; the note lets a person compare the two.
    return match?.type === 'issue' &&
      match.confidence >= RELATED_CONFIDENCE &&
      isElsewhere(report, match.issue)
      ? verdict('other_surface', FOUND.perhapsOtherApp)
      : verdict('new_problem', FOUND.notSure);
  }
  const found = ofMatch(report, match);
  // A match says what a report is about even when the report says little. A problem of its
  // own needs a description.
  return startsIssue(found.verdict, match.type) && !report.enoughInformation
    ? verdict('unclassified', FOUND.tooLittle)
    : found;
}

/** Verdicts whose report needs a problem of its own. */
export function startsIssue(
  found: ImprovementVerdict,
  matchType: VerdictMatch['type'] | null,
): boolean {
  if (found === 'unclassified') return false;
  if (found === 'new_problem' || found === 'feature_request' || found === 'other_surface') {
    return true;
  }
  // A repository record is not a problem in this system, so a report about one starts it.
  return matchType === 'history';
}
