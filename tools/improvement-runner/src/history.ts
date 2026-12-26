import { createHash } from 'node:crypto';

import { DEFAULT_BRANCH } from './config.ts';
import { HISTORY_BATCH, isCommitSha } from './contract.ts';
import type { ImprovementSurface, RunnerHistoryEntry } from './contract.ts';
import type { Git } from './git.ts';
import { sameRepository } from './github.ts';
import { Releases } from './releases.ts';
import type { Runner } from './task.ts';

/** How far back each kind of record goes. Older ones say little about a report of today. */
const COMMITS = 600;
const PAGES = 5;
const FLAWS_CLOSED_WITHIN = '90 days ago';

const FLAWS = 'audit/registers/known-flaws.md';
const CHANGELOG = 'CHANGELOG.md';
const TITLE = 300;
const BODY = 1_500;

const SURFACES: readonly ImprovementSurface[] = [
  'web',
  'desktop',
  'vscode',
  'cli',
  'chrome',
  'mobile',
];

function oneLine(text: string, max: number): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, max).trim();
}

const FLAW_ROW = /^\|\s*`?([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+)`?\s*\|([^|]*)\|(.*)\|\s*$/;

/** Rows of the known flaws register: `| ID | severity | summary | where |`. */
export function readFlaws(markdown: string): Map<string, RunnerHistoryEntry> {
  const flaws = new Map<string, RunnerHistoryEntry>();
  for (const line of markdown.split('\n')) {
    const [, ref, severity = '', rest = ''] = FLAW_ROW.exec(line) ?? [];
    if (!ref) continue;
    // A bar inside a cell is written `\|`.
    const [summary = '', ...where] = rest.split(/(?<!\\)\|/).map((cell) => cell.trim());
    const title = oneLine(summary, TITLE);
    if (!title) continue;
    const body = oneLine(
      `${summary} Severity: ${severity.trim()}. Where: ${where.join(' ')}`,
      BODY,
    );
    flaws.set(ref, { kind: 'known_flaw', ref, title, body, state: 'open' });
  }
  return flaws;
}

/** One entry for each bullet, so a report matches the change it is about and not a whole release. */
export function readReleaseNotes(markdown: string): RunnerHistoryEntry[] {
  const notes = new Map<string, RunnerHistoryEntry>();
  let heading = '';
  let date: string | null = null;
  for (const line of markdown.split('\n')) {
    if (line.startsWith('## ')) {
      heading = /^## \[([^\]]+)\]/.exec(line)?.[1] ?? line.slice(3).trim();
      date = /\b\d{4}-\d{2}-\d{2}\b/.exec(line)?.[0] ?? null;
      continue;
    }
    const bullet = /^[-*] (.+)$/.exec(line)?.[1];
    if (!bullet || !heading) continue;
    const title = oneLine(bullet, TITLE);
    const mark = createHash('sha256').update(title).digest('hex').slice(0, 8);
    const ref = `${date ?? 'undated'} ${mark}`;
    notes.set(ref, {
      kind: 'release_note',
      ref,
      title,
      body: oneLine(`${heading}. ${bullet}`, BODY),
      state: /^unreleased/i.test(heading) ? 'merged' : 'released',
      occurredAt: date ? `${date}T00:00:00Z` : null,
    });
  }
  return [...notes.values()];
}

async function fileAt(git: Git, commit: string, path: string): Promise<string> {
  const result = await git.attempt(['cat-file', 'blob', `${commit}:${path}`]);
  return result.exitCode === 0 ? result.stdout : '';
}

/** Open flaws from the register, and those that left it lately, which is how one is closed. */
async function flawEntries(git: Git, main: string): Promise<RunnerHistoryEntry[]> {
  const open = readFlaws(await fileAt(git, main, FLAWS));
  const before = await git.attempt([
    'rev-list',
    '-1',
    '--first-parent',
    `--before=${FLAWS_CLOSED_WITHIN}`,
    main,
  ]);
  const earlier = before.stdout.trim();
  if (!isCommitSha(earlier)) return [...open.values()];
  const closed = [...readFlaws(await fileAt(git, earlier, FLAWS)).values()]
    .filter(({ ref }) => !open.has(ref))
    .map((flaw) => ({ ...flaw, state: 'closed' as const }));
  return [...open.values(), ...closed];
}

async function commitEntries(git: Git, main: string): Promise<RunnerHistoryEntry[]> {
  const log = await git.read([
    'log',
    `--max-count=${COMMITS}`,
    '--no-merges',
    '--format=%H%x1f%cI%x1f%s%x1f%b%x1e',
    main,
  ]);
  return log.split('\x1e').flatMap((record) => {
    const [sha = '', date = '', subject = '', body = ''] = record.trim().split('\x1f');
    const title = oneLine(subject, TITLE);
    if (!isCommitSha(sha) || !title) return [];
    return {
      kind: 'commit' as const,
      ref: sha,
      title,
      body: oneLine(body, BODY),
      state: 'merged' as const,
      commitSha: sha,
      occurredAt: date,
    };
  });
}

const WRITERS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

/**
 * Records are read by a model that sorts customers' reports, and anybody with an account can
 * write an issue or a pull request in a public repository. Only the words of people who may
 * write to the repository are sent on. A branch of the repository itself, such as this runner's
 * own, can be pushed by nobody else either.
 */
async function githubEntries({ github, config }: Runner): Promise<RunnerHistoryEntry[]> {
  const entries: RunnerHistoryEntry[] = [];
  for (let page = 1; page <= PAGES; page += 1) {
    const issues = await github.recentIssues(page);
    for (const issue of issues) {
      // GitHub lists pull requests as issues too.
      if (issue.pull_request || !WRITERS.has(issue.author_association)) continue;
      const title = oneLine(issue.title, TITLE);
      if (!title) continue;
      entries.push({
        kind: 'github_issue',
        ref: `#${issue.number}`,
        title,
        body: oneLine(issue.body ?? '', BODY),
        state: issue.state,
        occurredAt: issue.closed_at ?? issue.created_at,
      });
    }
    if (issues.length < 100) break;
  }
  for (let page = 1; page <= PAGES; page += 1) {
    const pulls = await github.recentPullRequests(page);
    for (const pull of pulls) {
      const ours = sameRepository(pull.head.repo?.full_name ?? null, config.github.repository);
      if (!ours && !WRITERS.has(pull.author_association)) continue;
      const title = oneLine(pull.title, TITLE);
      if (!title) continue;
      const merged = pull.merged_at !== null;
      entries.push({
        kind: 'pull_request',
        ref: `#${pull.number}`,
        title,
        body: oneLine(pull.body ?? '', BODY),
        state: merged ? 'merged' : pull.state,
        commitSha: merged && isCommitSha(pull.merge_commit_sha) ? pull.merge_commit_sha : null,
        occurredAt: pull.merged_at ?? pull.closed_at ?? pull.created_at,
      });
    }
    if (pulls.length < 100) break;
  }
  return entries;
}

/** For each app, every commit its live build contains. Reading them once answers every entry. */
async function liveCommits(
  git: Git,
  releases: Releases,
): Promise<Map<ImprovementSurface, Set<string>>> {
  const live = new Map<ImprovementSurface, Set<string>>();
  for (const surface of SURFACES) {
    const commit =
      surface === 'web'
        ? releases.serving
        : surface === 'other'
          ? null
          : (releases.tagsOf(surface)?.at(-1)?.commit ?? null);
    if (!commit) continue;
    const list = await git.attempt(['rev-list', commit]);
    if (list.exitCode === 0) live.set(surface, new Set(list.stdout.split('\n')));
  }
  return live;
}

/** Tells the server what is already known and already solved, for reports to be matched with. */
export async function indexHistory(runner: Runner): Promise<number> {
  const { git, api, config, log, redact } = runner;
  const main = await git.fetchMain();
  const live = await liveCommits(git, await Releases.read(git, config, log));
  const entries = [
    ...(await flawEntries(git, main)),
    ...readReleaseNotes(await fileAt(git, main, CHANGELOG)),
    ...(await commitEntries(git, main)),
    ...(await githubEntries(runner)),
  ].map((entry) => ({
    ...entry,
    title: redact(entry.title),
    body: redact(entry.body ?? ''),
    releasedOn: SURFACES.filter(
      (surface) => entry.commitSha && live.get(surface)?.has(entry.commitSha),
    ),
  }));
  for (let start = 0; start < entries.length; start += HISTORY_BATCH) {
    await api.sendHistory(entries.slice(start, start + HISTORY_BATCH));
  }
  log(`${entries.length} records of ${DEFAULT_BRANCH} and GitHub sent`);
  return entries.length;
}
