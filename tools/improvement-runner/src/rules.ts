import type { ImprovementSurface, RunnerIssueBrief } from './contract.ts';
import type { Workspace } from './workspace.ts';

/**
 * The repository's own rules, handed to the model as text. The model's program is told to
 * load no project settings, hooks or instructions by itself, so what it knows of the rules is
 * exactly what the main branch says and never what a changed copy says.
 */

/** The specialist that owns each lane of docs/agent-context/lanes.json, from the agents' roster. */
const LANE_SPECIALISTS: Readonly<Record<string, string>> = {
  'cli-app': 'apps/cli-engineer',
  'rust-command-registry': 'apps/cli-engineer',
  'rust-runtime-protocol': 'apps/cli-engineer',
  'desktop-frontend': 'apps/desktop-engineer',
  'desktop-native': 'apps/desktop-engineer',
  'web-ui': 'apps/web-frontend-engineer',
  'web-api-billing': 'platform/backend-engineer',
  'enterprise-admin-surface': 'platform/backend-engineer',
  'mobile-app': 'apps/mobile-engineer',
  'mobile-native-store': 'apps/mobile-engineer',
  'chrome-extension': 'apps/chrome-extension-engineer',
  'vscode-extension': 'apps/vscode-extension-engineer',
  'contracts-types': 'platform/api-integration-engineer',
  'provider-routing': 'platform/ai-platform-engineer',
  'chat-artifacts': 'apps/cross-platform-integration-engineer',
  'backend-services': 'platform/backend-engineer',
  'database-compliance': 'platform/database-engineer',
  'repo-operability': 'security-infrastructure/devops-engineer',
  'audit-records': 'security-infrastructure/devops-engineer',
  'release-ci': 'security-infrastructure/devops-engineer',
};

/** Where to start when no file is known yet: the lane that holds the app people reported from. */
const SURFACE_LANES: Readonly<Record<ImprovementSurface, string | null>> = {
  web: 'web-ui',
  desktop: 'desktop-frontend',
  mobile: 'mobile-app',
  chrome: 'chrome-extension',
  vscode: 'vscode-extension',
  cli: 'cli-app',
  other: null,
};

const MAX_SPECIALISTS = 2;

interface Lane {
  readonly id: string;
  readonly name: string;
  readonly ownedWritePaths: readonly string[];
  readonly blockedPaths: readonly string[];
  readonly requiredChecks: readonly string[];
}

function matchesGlob(glob: string, path: string): boolean {
  if (glob.endsWith('/**')) return path.startsWith(glob.slice(0, -2));
  const pattern = glob
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]*');
  return new RegExp(`^${pattern}$`).test(path);
}

/** The lane whose glob names the most of the path, as the roster's precedence rule has it. */
export function laneOf(lanes: readonly Lane[], path: string): Lane | null {
  let best: { lane: Lane; length: number } | null = null;
  for (const lane of lanes) {
    for (const glob of lane.ownedWritePaths) {
      if (matchesGlob(glob, path) && glob.length > (best?.length ?? 0)) {
        best = { lane, length: glob.length };
      }
    }
  }
  return best?.lane ?? null;
}

const PATH_IN_TEXT = /\b(?:apps|packages|crates|services|docs|scripts|tools)\/[\w@./[\]()-]+/g;

export function pathsNamedIn(texts: readonly (string | null)[]): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    for (const match of text?.match(PATH_IN_TEXT) ?? []) found.add(match.replace(/[.)\]]+$/, ''));
  }
  return [...found];
}

async function readRule(workspace: Workspace, path: string): Promise<string | null> {
  const result = await workspace.attemptGit(['cat-file', 'blob', `${workspace.baseSha}:${path}`]);
  return result.exitCode === 0 ? result.stdout : null;
}

function withoutFrontmatter(markdown: string): string {
  return markdown.replace(/^---\n[\s\S]*?\n---\n/, '').trim();
}

function readLanes(text: string | null): Lane[] {
  if (text === null) return [];
  try {
    return (JSON.parse(text) as { lanes?: Lane[] }).lanes ?? [];
  } catch {
    return [];
  }
}

export async function repositoryRules(
  workspace: Workspace,
  issue: RunnerIssueBrief,
  history: readonly string[],
): Promise<string> {
  const lanes = readLanes(await readRule(workspace, 'docs/agent-context/lanes.json'));
  const named = pathsNamedIn([issue.rootCause, ...issue.components, ...history]);
  const chosen = new Map<string, Lane>();
  for (const path of named) {
    const lane = laneOf(lanes, path);
    if (lane) chosen.set(lane.id, lane);
  }
  if (chosen.size === 0) {
    for (const surface of issue.surfaces) {
      const lane = lanes.find(({ id }) => id === SURFACE_LANES[surface]);
      if (lane) chosen.set(lane.id, lane);
    }
  }

  const parts: string[] = [];
  const contract = await readRule(workspace, 'AGENTS.md');
  if (contract) parts.push(`# The repository's rules (AGENTS.md)\n\n${contract.trim()}`);
  for (const lane of chosen.values()) {
    parts.push(
      `# Lane: ${lane.name}\n\n` +
        `It owns: ${lane.ownedWritePaths.join(', ')}\n` +
        `Its engineer does not edit: ${lane.blockedPaths.join(', ')}`,
    );
  }
  const specialists = new Set(
    [...chosen.keys()].map((id) => LANE_SPECIALISTS[id]).filter((name) => name !== undefined),
  );
  for (const name of [...specialists].slice(0, MAX_SPECIALISTS)) {
    const text = await readRule(workspace, `.claude/agents/${name}.md`);
    if (text) parts.push(`# Your role: ${name}\n\n${withoutFrontmatter(text)}`);
  }
  return parts.join('\n\n---\n\n');
}
