import { mayDeploy } from './config.ts';
import type { RunnerConfig } from './config.ts';
import { isCommitSha } from './contract.ts';
import type { ImprovementSurface, RunnerFixObservation } from './contract.ts';
import { messageOf } from './errors.ts';
import { RELEASE_TAG_REFS } from './git.ts';
import type { Git } from './git.ts';
import { pause, requestJson } from './http.ts';
import type { Log } from './log.ts';

type Release = RunnerFixObservation['releases'][number];
type Installed = Exclude<ImprovementSurface, 'web' | 'other'>;

/**
 * The tags the release workflows start from (.github/workflows/release-*.yml). Desktop has
 * two shells with a tag each.
 */
const TAG_PREFIXES: Readonly<Record<Installed, readonly string[]>> = {
  cli: ['v-cli-'],
  chrome: ['v-ext-'],
  vscode: ['v-vscode-'],
  mobile: ['v-mobile-'],
  desktop: ['v-cloud-desktop-', 'v-desktop-'],
};

/** A trial version is not what people have, so only plain versions count. */
const VERSION = /^\d+\.\d+\.\d+$/;
const SECOND_READING_MS = 1_500;

interface ReleaseTag {
  readonly name: string;
  readonly version: string;
  readonly commit: string;
}

function byVersion(left: ReleaseTag, right: ReleaseTag): number {
  return left.version.localeCompare(right.version, 'en', { numeric: true });
}

/** The commit production says it serves, or null when it does not say. */
export async function servingCommit(productionUrl: string): Promise<string | null> {
  try {
    const answer = await requestJson({
      method: 'GET',
      url: `${productionUrl}/api/version`,
      headers: { 'cache-control': 'no-cache' },
    });
    const commit = (answer.body as { commit?: unknown } | null)?.commit;
    return answer.status === 200 && isCommitSha(commit) ? commit : null;
  } catch {
    return null;
  }
}

/** Read twice: while a release rolls out, two servers can answer with two commits. */
export async function settledCommit(
  productionUrl: string,
  betweenMs = SECOND_READING_MS,
): Promise<string | null> {
  const first = await servingCommit(productionUrl);
  if (first === null) return null;
  await pause(betweenMs);
  return (await servingCommit(productionUrl)) === first ? first : null;
}

/**
 * What each app gives to people, read once for a whole pass. What could not be read stays
 * unknown: the server takes "not released" after "released" as a rollback, so a network
 * fault must never be reported as one.
 */
export class Releases {
  readonly serving: string | null;
  /** When production was asked, which is earlier than anything read for one pull request. */
  readonly readAt: Date;
  readonly #git: Git;
  readonly #tags: readonly ReleaseTag[] | null;

  private constructor(
    git: Git,
    readAt: Date,
    serving: string | null,
    tags: readonly ReleaseTag[] | null,
  ) {
    this.readAt = readAt;
    this.#git = git;
    this.serving = serving;
    this.#tags = tags;
  }

  static async read(git: Git, config: RunnerConfig, log: Log): Promise<Releases> {
    const readAt = new Date();
    const serving = config.productionUrl ? await settledCommit(config.productionUrl) : null;
    if (config.productionUrl && !serving) log('production did not name one commit');
    if (serving) await git.fetchCommit(serving);
    let tags: ReleaseTag[] | null = null;
    try {
      await git.fetchReleaseTags();
      const rows = await git.read([
        'for-each-ref',
        '--format=%(refname:lstrip=3) %(objectname) %(*objectname)',
        RELEASE_TAG_REFS,
      ]);
      tags = rows
        .split('\n')
        .filter((row) => row !== '')
        .map((row) => {
          const [name = '', object = '', peeled = ''] = row.split(' ');
          return { name, version: name.slice(name.lastIndexOf('-') + 1), commit: peeled || object };
        })
        .filter(({ version }) => VERSION.test(version));
    } catch (error) {
      log(`the release tags could not be read (${messageOf(error)})`);
    }
    return new Releases(git, readAt, serving, tags);
  }

  tagsOf(surface: Installed): readonly ReleaseTag[] | null {
    if (this.#tags === null) return null;
    const prefixes = TAG_PREFIXES[surface];
    return this.#tags
      .filter(({ name, version }) => prefixes.some((prefix) => name === `${prefix}${version}`))
      .sort(byVersion);
  }

  /** Where a merged commit is, for one app. Null when it cannot be told now. */
  async of(surface: ImprovementSurface, commit: string): Promise<Release | null> {
    if (surface === 'other') return null;
    if (surface === 'web') {
      if (this.serving === null) return null;
      const held = await this.#git.contains(this.serving, commit);
      if (held === null) return null;
      const short = this.serving.slice(0, 10);
      return {
        surface,
        state: held ? 'released' : 'waiting',
        version: null,
        commitSha: this.serving,
        evidence: `Production reports commit ${short}, which ${held ? 'contains' : 'does not contain'} the merge.`,
      };
    }
    const tags = this.tagsOf(surface);
    if (tags === null) return null;
    for (const tag of tags) {
      const held = await this.#git.contains(tag.commit, commit);
      if (held === null) return null;
      if (held) {
        return {
          surface,
          state: 'released',
          version: tag.version,
          commitSha: tag.commit,
          evidence: `Release tag ${tag.name} contains the merge.`,
        };
      }
    }
    const newest = tags.at(-1);
    return {
      surface,
      state: 'waiting',
      version: null,
      commitSha: null,
      evidence: newest
        ? `The newest release tag ${newest.name} does not contain the merge.`
        : 'This app has no release tag yet.',
    };
  }
}

export interface DeployCandidate {
  readonly commitSha: string;
  readonly servingSha: string;
  readonly onlyEngineChanges: boolean;
}

/**
 * The newest merged fix that production does not serve. Anything else between the two commits
 * would go live with it, and then somebody has to look at more than the fix.
 */
export async function deployCandidate(
  git: Git,
  config: RunnerConfig,
  releases: Releases,
  webFixes: readonly string[],
): Promise<DeployCandidate | null> {
  const { serving } = releases;
  if (!mayDeploy(config) || serving === null || webFixes.length === 0) return null;
  const main = await git.mainCommit();
  const missing = await git.attempt(['rev-list', '--first-parent', `${serving}..${main}`]);
  if (missing.exitCode !== 0) return null;
  // Newest first, each merge on the main branch once.
  const waiting = missing.stdout.split('\n').filter((commit) => commit !== '');
  const newest = waiting.findIndex((commit) => webFixes.includes(commit));
  const commitSha = waiting[newest];
  if (commitSha === undefined) return null;
  const goingLive = waiting.slice(newest);
  // Production on a commit outside the main branch holds something that would be taken away.
  const servesMain = (await git.contains(main, serving)) === true;
  return {
    commitSha,
    servingSha: serving,
    onlyEngineChanges: servesMain && goingLive.every((commit) => webFixes.includes(commit)),
  };
}
