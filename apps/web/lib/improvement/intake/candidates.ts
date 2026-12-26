import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  IMPROVEMENT_CLOSED_STATUSES,
  improvementIssueRef,
  type ImprovementHistoryKind,
  type ImprovementIssueStatus,
  type ImprovementSurface,
  type RunnerHistoryEntry,
} from '@agiworkforce/cloud-contracts/improvement';

import { givesInstructions } from './suspicion';

/**
 * Known problems and repository records a report may be about. Words and letter groups are
 * compared by the database, so a report costs a model call over a few candidates and never
 * over everything known.
 */

export const ISSUE_CANDIDATES_MAX = 8;
export const HISTORY_CANDIDATES_MAX = 6;
const RECENTLY_FINISHED_DAYS = 180;
const PROBLEM_SHOWN = 500;
const HISTORY_BODY_SHOWN = 400;
const KNOWN_COMPONENTS_MAX = 40;
/** Records are written by anybody who may open one, so more are read than shown and some are left out. */
const HISTORY_CANDIDATES_READ = 3 * HISTORY_CANDIDATES_MAX;
/** Below this a shared letter group is chance. */
const MIN_SIMILARITY = 0.12;
/** An older issue the first search did not show has to resemble the description this much to be looked at again. */
const RESEMBLES = 0.32;
/** An issue is dated by the start of its transaction, so one stored after the search can be dated before it. */
const COMMIT_MARGIN_SECONDS = 120;

export interface IssueCandidate {
  readonly type: 'issue';
  readonly ref: string;
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: ImprovementIssueStatus;
  readonly surfaces: readonly ImprovementSurface[];
  readonly components: readonly string[];
}

export interface HistoryCandidate {
  readonly type: 'history';
  readonly ref: string;
  readonly kind: ImprovementHistoryKind;
  /** The record's own name, without the kind the model sees before it. */
  readonly recordRef: string;
  readonly title: string;
  readonly description: string;
  readonly state: RunnerHistoryEntry['state'];
  readonly releasedOn: readonly ImprovementSurface[];
  readonly occurredAt: Date | null;
}

export type Candidate = IssueCandidate | HistoryCandidate;

interface IssueCandidateRow {
  id: string;
  number: string | number;
  title: string;
  problem: string;
  status: ImprovementIssueStatus;
  surfaces: ImprovementSurface[];
  components: string[];
}

interface HistoryCandidateRow {
  kind: ImprovementHistoryKind;
  ref: string;
  title: string;
  body: string;
  state: RunnerHistoryEntry['state'];
  released_on: ImprovementSurface[];
  dated_at: Date | string | null;
}

/**
 * Any shared word finds a row; the rank then orders by how many and how rare. `plainto`
 * drops every operator a report could type, so its text is never read as a query.
 */
const ANY_WORD = (parameter: string) =>
  `(select nullif(replace(plainto_tsquery('english', ${parameter})::text, ' & ', ' | '), '')::tsquery as query)`;

const ISSUE_COLUMNS = `i.id, i.number, i.title, left(i.problem, ${PROBLEM_SHOWN}) as problem, i.status,
              i.surfaces, i.components`;

/** A duplicate is never offered: the issue it points at is. */
const STILL_RELEVANT = `i.status <> 'duplicate'
          and (i.status <> all($2::text[])
               or i.status_changed_at > now() - interval '${RECENTLY_FINISHED_DAYS} days')`;

const FINISHED: readonly string[] = IMPROVEMENT_CLOSED_STATUSES;

function toIssue(row: IssueCandidateRow): IssueCandidate {
  return {
    type: 'issue',
    ref: improvementIssueRef(Number(row.number)),
    id: row.id,
    title: row.title,
    description: row.problem,
    status: row.status,
    surfaces: row.surfaces,
    components: row.components,
  };
}

async function findIssues(db: DatabaseAdapter, searchText: string): Promise<IssueCandidate[]> {
  const rows = await db.query<IssueCandidateRow>(
    `select ${ISSUE_COLUMNS}
       from public.improvement_issues i
      cross join ${ANY_WORD('$1')} words
      cross join lateral (
        select greatest(similarity(i.title, $1), word_similarity(i.title, $1),
                        similarity(left(i.problem, ${PROBLEM_SHOWN}), $1)) as letters
      ) likeness
      where ${STILL_RELEVANT}
        and (i.search @@ words.query or likeness.letters >= ${MIN_SIMILARITY})
      order by coalesce(ts_rank(i.search, words.query, 1), 0) + likeness.letters desc, i.id
      limit ${ISSUE_CANDIDATES_MAX}`,
    [searchText, FINISHED],
  );
  return rows.map(toIssue);
}

async function findHistory(db: DatabaseAdapter, searchText: string): Promise<HistoryCandidate[]> {
  const rows = await db.query<HistoryCandidateRow>(
    `select h.kind, h.ref, h.title, left(h.body, ${HISTORY_BODY_SHOWN}) as body, h.state,
            h.released_on, h.dated_at
       from public.improvement_history h
      cross join ${ANY_WORD('$1')} words
      where h.search @@ words.query
      order by ts_rank(h.search, words.query, 1) desc, h.dated_at desc nulls last, h.kind, h.ref
      limit ${HISTORY_CANDIDATES_READ}`,
    [searchText],
  );
  // A record that tries to direct the analyst would speak through somebody else's report.
  const honest = rows.filter((row) => !givesInstructions(`${row.title}\n${row.body}`));
  return honest.slice(0, HISTORY_CANDIDATES_MAX).map((row) => ({
    type: 'history',
    ref: `${row.kind}:${row.ref}`,
    kind: row.kind,
    recordRef: row.ref,
    title: row.title,
    description: row.body,
    state: row.state,
    releasedOn: row.released_on,
    occurredAt: row.dated_at ? new Date(row.dated_at) : null,
  }));
}

export interface CandidateSearch {
  readonly candidates: Candidate[];
  /** Any issue dated from here on may have been stored after the search. */
  readonly newerFrom: Date;
}

export async function findCandidates(
  db: DatabaseAdapter,
  searchText: string,
): Promise<CandidateSearch> {
  const [clock] = await db.query<{ at: Date | string }>(
    `select now() - make_interval(secs => ${COMMIT_MARGIN_SECONDS}) as at`,
  );
  const [issues, history] = await Promise.all([
    findIssues(db, searchText),
    findHistory(db, searchText),
  ]);
  return { candidates: [...issues, ...history], newerFrom: new Date(clock!.at) };
}

/** The names already in use for parts of the product, so one part does not get two. */
export async function readKnownComponents(db: DatabaseAdapter): Promise<string[]> {
  const rows = await db.query<{ component: string }>(
    `select component from public.improvement_issues i cross join unnest(i.components) component
      group by component order by count(*) desc, component limit ${KNOWN_COMPONENTS_MAX}`,
  );
  return rows.map((row) => row.component);
}

export interface UnseenIssue extends IssueCandidate {
  /** How alike the two titles are, from 0 to 1. A description can be alike for any fault of a kind. */
  readonly titleLikeness: number;
}

/**
 * Issues the first search did not offer and that resemble the analyst's own description: one
 * made while the model was reading, or one the report's own words hid, as a report in another
 * language does. Read under the lock that every new issue takes, so what is found is final.
 */
export async function findUnseenIssues(
  db: DatabaseAdapter,
  input: {
    readonly title: string;
    readonly observed: string;
    readonly seenIssueIds: readonly string[];
    readonly newerFrom: Date;
    readonly limit: number;
  },
): Promise<UnseenIssue[]> {
  const rows = await db.query<IssueCandidateRow & { title_likeness: number }>(
    `select ${ISSUE_COLUMNS}, similarity(i.title, $1) as title_likeness
       from public.improvement_issues i
      cross join lateral (
        select greatest(similarity(i.title, $1),
                        similarity(left(i.problem, ${PROBLEM_SHOWN}), left($4, ${PROBLEM_SHOWN})))
               as letters
      ) likeness
      where ${STILL_RELEVANT}
        and i.id <> all($3::uuid[])
        and likeness.letters >=
            case when i.created_at >= $6::timestamptz then ${MIN_SIMILARITY} else ${RESEMBLES} end
      order by likeness.letters desc, i.id
      limit $5`,
    [
      input.title,
      FINISHED,
      [...input.seenIssueIds],
      input.observed,
      input.limit,
      input.newerFrom.toISOString(),
    ],
  );
  return rows.map((row) => ({ ...toIssue(row), titleLikeness: Number(row.title_likeness) }));
}
