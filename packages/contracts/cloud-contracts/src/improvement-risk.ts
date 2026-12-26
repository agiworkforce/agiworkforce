/**
 * How risky a change is, decided from the files it touches and never from what an agent
 * says about it. The server uses it to choose who must approve; the engineering runner
 * uses the same rules before it commits, so neither side can be talked into a lower class.
 *
 * A path no rule names is `medium`: an unknown file is not a safe one. `forbidden` is not
 * a class of change but a stop: these files hold the limits an agent works under, or act
 * outside the repository, so an agent may never edit them, with or without approval.
 */

export const IMPROVEMENT_RISK_CLASSES = ['low', 'medium', 'high'] as const;
export type ImprovementRiskClass = (typeof IMPROVEMENT_RISK_CLASSES)[number];

export interface ImprovementRiskRule {
  readonly pattern: RegExp;
  readonly reason: string;
}

/** Files that set an agent's own limits, or that act on something outside the repository. */
export const FORBIDDEN_PATHS: readonly ImprovementRiskRule[] = [
  { pattern: /(^|\/)(AGENTS|CLAUDE)\.md$/, reason: 'the rules agents work under' },
  { pattern: /^\.(claude|agents|codex|cursor)\//, reason: 'agent configuration' },
  { pattern: /^\.github\//, reason: 'continuous integration and repository settings' },
  { pattern: /^\.husky\//, reason: 'commit and push checks' },
  { pattern: /^\.agi-guardian\.yml$/, reason: 'the review policy' },
  { pattern: /^skills-lock\.json$/, reason: 'pinned skills' },
  { pattern: /^scripts\/(check-|config\/|lib\/|qa\/|release\/)/, reason: 'a repository guard' },
  { pattern: /^scripts\/.*(ratchet|baseline|floor)/, reason: 'a guard baseline' },
  { pattern: /^infrastructure\//, reason: 'production infrastructure' },
  { pattern: /(^|\/)(pnpm-lock\.yaml|Cargo\.lock)$/, reason: 'a lockfile' },
  { pattern: /(^|\/)\.env/, reason: 'environment configuration' },
  { pattern: /(^|\/)vercel\.json$/, reason: 'the deployment configuration' },
  { pattern: /^apps\/web\/db\/neon\//, reason: 'a database migration' },
  { pattern: /^apps\/web\/lib\/improvement\//, reason: 'the improvement engine itself' },
  {
    pattern: /^apps\/web\/app\/api\/(admin\/)?improvement\//,
    reason: 'the improvement engine itself',
  },
  { pattern: /^tools\/improvement-runner\//, reason: 'the improvement engine itself' },
  {
    pattern: /^packages\/contracts\/cloud-contracts\/src\/improvement/,
    reason: 'the improvement engine itself',
  },
  { pattern: /^audit\/(baselines|ledger)\//, reason: 'recorded evidence' },
];

const HIGH_WORDS =
  /(^|[/_.-])(auth|authn|authz|authorization|identity|session|sessions|login|sso|scim|mfa|totp|passkey|step-up|csrf|security|secret|secrets|credential|credentials|crypto|encryption|token|tokens|billing|payment|payments|stripe|subscription|subscriptions|refund|refunds|invoice|credit|credits|ledger|entitlement|entitlements|quota|pricing|price|erasure|deletion|delete-account|privacy|consent|retention|egress|permission|permissions|moderation|tenant|tenancy|rls)([/_.-]|$)/i;

/** Changes a person must allow, whatever the tests say. */
export const HIGH_RISK_PATHS: readonly ImprovementRiskRule[] = [
  { pattern: HIGH_WORDS, reason: 'accounts, money, security or personal data' },
  {
    pattern: /^apps\/[^/]+\/(src\/)?features\/(admin|account|billing|auth)\//,
    reason: 'the staff console, accounts or money',
  },
  { pattern: /^apps\/web\/proxy\.ts$/, reason: 'the request gate of the whole site' },
  { pattern: /^apps\/web\/lib\/server\//, reason: 'server policy code' },
  {
    pattern: /^apps\/web\/app\/api\/(admin|operator|cron|internal)\//,
    reason: 'staff or scheduled work',
  },
  { pattern: /^apps\/web\/lib\/jobs\//, reason: 'background work' },
  { pattern: /^apps\/web\/content\/legal\//, reason: 'published legal text' },
  {
    pattern: /^packages\/contracts\/(trust-boundaries|compliance|licensing)\//,
    reason: 'a trust boundary',
  },
  { pattern: /^packages\/platform\//, reason: 'a shared platform seam' },
  {
    pattern: /^packages\/ai\/(routing|model-registry|provider-runtime|providers)\//,
    reason: 'model routing',
  },
  { pattern: /^crates\/.*(sandbox|exec|policy|protocol)/, reason: 'the command safety layer' },
  { pattern: /^services\//, reason: 'a separately deployed service' },
  {
    pattern: /(^|\/)(package\.json|Cargo\.toml|pnpm-workspace\.yaml|turbo\.json)$/,
    reason: 'dependencies or build setup',
  },
  { pattern: /(^|\/)(Dockerfile|docker-compose\.ya?ml)$/, reason: 'a deployment image' },
  {
    pattern: /(^|\/)(next|vite|electron|metro|babel|app)\.config\.[a-z]+$/,
    reason: 'build configuration',
  },
  { pattern: /^public-repos\//, reason: 'what leaves for the public repositories' },
  { pattern: /^scripts\//, reason: 'repository tooling' },
];

/** Changes whose worst case is a wrong word or a misplaced element. */
export const LOW_RISK_PATHS: readonly ImprovementRiskRule[] = [
  { pattern: /^docs\/(?!compliance|security|runbooks|decisions)/, reason: 'documentation' },
  { pattern: /^knowledge-base\//, reason: 'documentation' },
  { pattern: /^apps\/web\/content\/(support|blog|docs)\//, reason: 'help and site text' },
  { pattern: /\.(css|module\.css)$/, reason: 'styling' },
  { pattern: /(^|\/)(__tests__|test|tests|e2e)\//, reason: 'a test' },
  { pattern: /\.(test|spec)\.[a-z]+$/, reason: 'a test' },
  { pattern: /^apps\/[^/]+\/.*\/components\/.*\.tsx$/, reason: 'one component' },
  { pattern: /^packages\/ui\/[^/]+\/src\/.*\/components\/.*\.tsx$/, reason: 'one component' },
];

const TEST_PATH = /(^|\/)(__tests__|test|tests|e2e)\/|\.(test|spec)\.[a-z]+$/;

export function isTestPath(path: string): boolean {
  return TEST_PATH.test(path);
}

/** Issue kinds that are high risk whatever file the fix lands in. */
export const HIGH_RISK_ISSUE_KINDS: readonly string[] = ['security', 'account_billing'];

export const LOW_RISK_MAX_FILES = 6;
export const LOW_RISK_MAX_LINES = 150;
export const MEDIUM_RISK_MAX_FILES = 25;
export const MEDIUM_RISK_MAX_LINES = 800;

/** A path as the rules read it: repository-relative, forward slashes, no `.` or `..` parts. */
export function normalizeRepositoryPath(path: string): string | null {
  const parts = path.replace(/\\/g, '/').split('/');
  if (parts[0] === '' || parts.includes('..')) return null;
  const kept = parts.filter((part) => part !== '.' && part !== '');
  return kept.length > 0 ? kept.join('/') : null;
}

export interface ImprovementRiskInput {
  readonly files: readonly string[];
  readonly linesChanged?: number;
  readonly issueKind?: string;
  readonly surfaces?: readonly string[];
}

export interface ImprovementRiskAssessment {
  readonly riskClass: ImprovementRiskClass;
  readonly reasons: string[];
  /** Files an agent may not edit at all. Any entry stops the work. */
  readonly forbidden: { path: string; reason: string }[];
}

function matchRule(rules: readonly ImprovementRiskRule[], path: string) {
  return rules.find((rule) => rule.pattern.test(path));
}

/** `BillingSection.tsx` read as `Billing-Section.tsx`, so a word inside a name is still a word. */
function withWordBreaks(path: string): string {
  return path.replace(/([a-z0-9])([A-Z])/g, '$1-$2');
}

const RANK: Readonly<Record<ImprovementRiskClass, number>> = { low: 0, medium: 1, high: 2 };

export function higherRisk(
  left: ImprovementRiskClass,
  right: ImprovementRiskClass,
): ImprovementRiskClass {
  return RANK[left] >= RANK[right] ? left : right;
}

/** True when `riskClass` is at or under the most the founder lets through. `none` lets nothing through. */
export function riskIsWithin(
  riskClass: ImprovementRiskClass,
  ceiling: ImprovementRiskClass | 'none',
): boolean {
  return ceiling !== 'none' && RANK[riskClass] <= RANK[ceiling];
}

export function assessChangeRisk(input: ImprovementRiskInput): ImprovementRiskAssessment {
  let riskClass: ImprovementRiskClass = 'low';
  const reasons = new Set<string>();
  const forbidden: { path: string; reason: string }[] = [];
  const raise = (to: ImprovementRiskClass, reason: string) => {
    riskClass = higherRisk(riskClass, to);
    reasons.add(reason);
  };

  if (input.files.length === 0) raise('medium', 'no file is named yet');

  for (const raw of input.files) {
    const path = normalizeRepositoryPath(raw);
    if (path === null) {
      forbidden.push({ path: raw, reason: 'a path outside the repository' });
      continue;
    }
    const stop = matchRule(FORBIDDEN_PATHS, path);
    if (stop) {
      forbidden.push({ path, reason: stop.reason });
      raise('high', stop.reason);
      continue;
    }
    // A test of sensitive code changes no behaviour, but one that is weakened hides a
    // fault, so it carries the class of what it tests.
    const high =
      matchRule(HIGH_RISK_PATHS, path) ?? matchRule(HIGH_RISK_PATHS, withWordBreaks(path));
    if (high) {
      raise('high', high.reason);
      continue;
    }
    if (!matchRule(LOW_RISK_PATHS, path)) raise('medium', `shared or unlisted code (${path})`);
  }

  const lines = input.linesChanged ?? 0;
  if (input.files.length > MEDIUM_RISK_MAX_FILES || lines > MEDIUM_RISK_MAX_LINES) {
    raise('high', 'a large change');
  } else if (input.files.length > LOW_RISK_MAX_FILES || lines > LOW_RISK_MAX_LINES) {
    raise('medium', 'more than a small change');
  }
  if (input.issueKind && HIGH_RISK_ISSUE_KINDS.includes(input.issueKind)) {
    raise('high', 'the problem itself is about security, accounts or money');
  }
  if ((input.surfaces?.length ?? 0) > 1) raise('medium', 'several product surfaces');

  return { riskClass, reasons: [...reasons].slice(0, 12), forbidden };
}
