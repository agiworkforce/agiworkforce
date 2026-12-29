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

const ENGINE = 'the improvement engine itself';

/** Files that set an agent's own limits, or that act on something outside the repository. */
export const FORBIDDEN_PATHS: readonly ImprovementRiskRule[] = [
  {
    pattern: /(^|\/)(AGENTS|CLAUDE|GEMINI)(\.local)?\.md$/i,
    reason: 'the rules agents work under',
  },
  { pattern: /^docs\/(standards|agent-context)\//, reason: 'the rules agents work under' },
  { pattern: /(^|\/)\.(claude|agents|codex|cursor|gemini)\//, reason: 'agent configuration' },
  { pattern: /^\.[^/]+$/, reason: 'repository settings' },
  { pattern: /(^|\/)(\.npmrc$|\.cargo\/)/, reason: 'where packages come from' },
  { pattern: /(^|\/)\.github\//, reason: 'continuous integration and repository settings' },
  { pattern: /^\.husky\//, reason: 'commit and push checks' },
  { pattern: /^skills-lock\.json$/, reason: 'pinned skills' },
  { pattern: /^scripts\/(check-|config\/|lib\/|qa\/|release\/)/, reason: 'a repository guard' },
  { pattern: /^scripts\/.*(ratchet|baseline|floor)/, reason: 'a guard baseline' },
  { pattern: /^packages\/guardian\//, reason: 'the review policy' },
  { pattern: /^infrastructure\//, reason: 'production infrastructure' },
  { pattern: /(^|\/)(pnpm-lock\.yaml|Cargo\.lock)$/, reason: 'a lockfile' },
  { pattern: /(^|\/)\.env/, reason: 'environment configuration' },
  { pattern: /(^|\/)vercel(\.json|-ignore-build\.sh)$/, reason: 'the deployment configuration' },
  { pattern: /^apps\/web\/db\/neon\//, reason: 'a database migration' },
  { pattern: /(^|\/)(product-)?improvement(-[a-z-]+)?\//, reason: ENGINE },
  { pattern: /^apps\/web\/lib\/prompts\/improvement-/, reason: ENGINE },
  {
    pattern: /^packages\/contracts\/cloud-contracts\/src\/(__tests__\/)?improvement/,
    reason: ENGINE,
  },
  { pattern: /^audit\/(baselines|ledger)\//, reason: 'recorded evidence' },
];

const alternatives = (patterns: string) => patterns.trim().split(/\s+/).join('|');

/** Found anywhere in a path, inside a longer name too. */
const SENSITIVE_STEMS = new RegExp(
  alternatives(String.raw`
    auth(?!or(?!i[sz])) sign-?(in|up|out)(?!g) log-?(in|out)(?![a-z]) clerk impersonat
    passw passcode passkey passphrase credential secret keychain keyring keystore crypt cipher
    csrf saniti[sz] redact injection quarantin permission moderat privacy erasure
    checkout stripe billing payment refund invoice subscription entitlement purchas paywall pricing
    webhook quota rate-?limit allow-?list deny-?list block-?list feature-?flag kill-?switch lockdown
  `),
  'i',
);

/** Whole words of a path. As a part of another word they would mean something else. */
const SENSITIVE_WORDS = new RegExp(
  `(^|[^a-z0-9])(${alternatives(String.raw`
    identity identities sessions? sso scim saml oidc jwts? jwks pkce mfa 2fa totp otp two-?factor
    backup-codes? step-up biometrics? recover recovery tokens? api-?keys? byok keys? signatures?
    signing signed hmac e2ee vault ssh pair pairing devices? emails?
    security secure safe safety sensitive guarded escape cors csp egress firewall proxy ipc iframe
    embed(s|ded)? artifact-(preview|thumbnail) deep-?links? sandbox(es|ing|ed)? isolation leaks?
    takeovers? compromised? trust(ed)? polic(y|ies) guards? guardrails? gates? boundar(y|ies) hitl approvals? approve abuse
    limits? limiter throttle restrictions? levers? flags? rollouts? remote-control mcp updater?
    access acl allowed scopes? grants? grantable principals? revoke revocation deprovision
    admins? staff operators? roles? rbac members? invites? invitations? teams? seats? owners?
    ownership organizations? workspaces? enterprise tenants? tenancy rls accounts? profiles? claims?
    credits? ledger prices? plans? upgrades? top-?ups? wallet balances? coupons? promotions? promos?
    spend spending overage charges? costs? tax iap store-?kit portal trials? referrals? usage
    metering funding settle(ment)? reconciliation allowance budgets? plaid eligibility
    deleted? deletes deletion erase purge wipe trash retention exports? shar(e|es|ing) uploads?
    presign personal legal terms compliance consent disclosures? onboarding cookies? analytics
    telemetry diagnostics residency us-only regions? eu age-assurance dpa acceptable-use
    subprocessors? appeals? validat(e|ion|ions|or) verif(y|ied|ication) prompts? instructions?
  `)})([^a-z0-9]|$)`,
  'i',
);

const SENSITIVE = 'accounts, access, money, security, personal data or a limit on any of them';

/** Changes a person must allow, whatever the tests say. */
export const HIGH_RISK_PATHS: readonly ImprovementRiskRule[] = [
  { pattern: SENSITIVE_STEMS, reason: SENSITIVE },
  { pattern: SENSITIVE_WORDS, reason: SENSITIVE },
  // The top folder of the same name holds the repository's own register of open work.
  { pattern: /[^a-z0-9]audits?([^a-z0-9]|$)/i, reason: 'the record of who did what' },
  {
    pattern:
      /^apps\/[^/]+\/(src\/)?features\/(workspace-console|workspaces|support|support-desk|developers|code|sites|connectors|integrations|directory|desktop-host|security-scan|finance|health|companion)\//,
    reason: 'a part of the product that manages access, money or private data',
  },
  {
    pattern: /\/(CalculationCard|JsonLd|FilePreviewModal|ServedListRow)\.tsx$/,
    reason: 'markup that is put into the page as it is',
  },
  { pattern: /\/(WebAppShell|WebSettingsModal)\.tsx$/, reason: 'where people sign out' },
  {
    pattern:
      /^apps\/web\/(lib\/(agents|code-execution|config|connectors|context|developer-api|e2b|guest-chat|server|services|slack|support|triggers|url-fetch|web-search|workflows)\/|lib\/[^/]+$|features\/[^/]+\/server\/)/,
    reason: 'server code that works on accounts and their data',
  },
  {
    pattern: /^apps\/web\/app\/(api\/|.*\/route\.tsx?$)/,
    reason: 'an endpoint, which checks who asks',
  },
  {
    pattern: /^apps\/web\/app\/\.well-known\//,
    reason: 'what other systems trust the site by',
  },
  { pattern: /^apps\/web\/lib\/jobs\//, reason: 'background work' },
  { pattern: /^packages\/platform\//, reason: 'a shared platform seam' },
  {
    pattern: /^packages\/contracts\/(trust-boundaries|compliance|licensing)\//,
    reason: 'a trust boundary',
  },
  {
    pattern: /^packages\/ai\/(routing|model-registry|provider-runtime|providers)\//,
    reason: 'model routing',
  },
  { pattern: /^packages\/tools\//, reason: 'what an agent may do on a machine' },
  { pattern: /^crates\//, reason: 'the runtime that runs commands and holds keys' },
  {
    pattern: /^apps\/desktop\/(electron|src-tauri)\//,
    reason: 'the part of the desktop app that reaches the computer',
  },
  {
    pattern: /^apps\/cli\/src\/(?!tui\/)/,
    reason: 'the part of the command line app that reaches the computer',
  },
  {
    pattern: /^apps\/extension\/src\/(?!.*\/components\/)/,
    reason: 'the part of the browser extension that reads and acts on pages',
  },
  {
    pattern: /^apps\/mobile\/(lib|storage|services|native)\//,
    reason: 'what the mobile app keeps on the device and sends',
  },
  {
    pattern:
      /^apps\/(desktop\/src\/(App\.tsx$|(api|lib|runtime|services|utils)\/)|extension-vscode\/src\/((core|integrations|utils)\/|extension\.ts$|features\/(settings|surfaces)\/)|mobile\/app\/([^/]+\/)*_layout\.tsx$)/,
    reason: 'where an app keeps its keys and signs people in',
  },
  {
    pattern: /^apps\/[^/]+\/(src\/)?features\/settings\/(hooks|services|index)/,
    reason: 'what a settings page changes on the account',
  },
  { pattern: /^apps\/[^/]+\/scripts\//, reason: 'how an app is built and published' },
  { pattern: /^apps\/[^/]+\/[^/]+$/, reason: 'how an app is built, started or guarded' },
  { pattern: /^tools\/skill-vetting\//, reason: 'what a skill is checked for' },
  { pattern: /^services\//, reason: 'a separately deployed service' },
  { pattern: /^patches\//, reason: 'a changed dependency' },
  {
    pattern: /(^|\/)(package\.json|Cargo\.toml|deny\.toml|pnpm-workspace\.yaml|turbo\.json)$/,
    reason: 'dependencies or build setup',
  },
  { pattern: /(^|\/)(Dockerfile|docker-compose\.ya?ml)$/, reason: 'a deployment image' },
  { pattern: /(^|\/)manifest[^/]*\.(json|ts|js|mjs)$/, reason: 'what an app may reach' },
  {
    pattern: /(^|\/)([^/]+\.config\.[a-z.]+|(tsconfig[^/]*|knip|eas|app)\.json|\.eslintrc[^/]*)$/,
    reason: 'build configuration or the checks it runs',
  },
  { pattern: /^public-repos\//, reason: 'what leaves for the public repositories' },
  { pattern: /^scripts\//, reason: 'repository tooling' },
];

const TEST_FILE = /(^|\/)(__tests__|__mocks__|e2e)\/|\.(test|spec)\.[a-z]+$/;
const TEST_NAMED_FOLDER = /(^|\/)(test|tests)\//;
/** Where a folder's name is an address people reach, so one named `test` holds no test. */
const ROUTED = /(^|\/)app\//;

export function isTestPath(path: string): boolean {
  return TEST_FILE.test(path) || (TEST_NAMED_FOLDER.test(path) && !ROUTED.test(path));
}

/** Changes whose worst case is a wrong word or a misplaced element. */
export const LOW_RISK_PATHS: readonly ImprovementRiskRule[] = [
  // Agents read every other folder of docs, and the knowledge base, before they work.
  { pattern: /^docs\/(marketing|research)\/.*\.md$/, reason: 'documentation' },
  { pattern: /^apps\/web\/content\/(support|blog|docs)\//, reason: 'help and site text' },
  { pattern: /\.css$/, reason: 'styling' },
  { pattern: /^apps\/[^/]+\/.*\/components\/.*\.tsx$/, reason: 'one component' },
  { pattern: /^packages\/ui\/[^/]+\/src\/.*\/components\/.*\.tsx$/, reason: 'one component' },
];

/** Issue kinds that are high risk whatever file the fix lands in. */
export const HIGH_RISK_ISSUE_KINDS: readonly string[] = ['security', 'account_billing'];

export function isHighRiskKind(issueKind: string): boolean {
  return HIGH_RISK_ISSUE_KINDS.includes(issueKind);
}

/**
 * The risk that counts when something is decided. The class stored with a change was computed
 * from its files when the change was recorded, and its problem can be found to be about security
 * or money afterwards, so nothing may be decided on the stored class alone.
 */
export function riskNow(stored: ImprovementRiskClass, issueKind: string): ImprovementRiskClass {
  return isHighRiskKind(issueKind) ? 'high' : stored;
}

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

/** `SSOBillingForm.tsx` read as `SSO-Billing-Form.tsx`, so a word inside a name is still a word. */
function withWordBreaks(path: string): string {
  return path.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2');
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
    if (!isTestPath(path) && !matchRule(LOW_RISK_PATHS, path)) {
      raise('medium', `shared or unlisted code (${path})`);
    }
  }

  const lines = input.linesChanged ?? 0;
  if (input.files.length > MEDIUM_RISK_MAX_FILES || lines > MEDIUM_RISK_MAX_LINES) {
    raise('high', 'a large change');
  } else if (input.files.length > LOW_RISK_MAX_FILES || lines > LOW_RISK_MAX_LINES) {
    raise('medium', 'more than a small change');
  }
  if (input.issueKind && isHighRiskKind(input.issueKind)) {
    raise('high', 'the problem itself is about security, accounts or money');
  }
  if ((input.surfaces?.length ?? 0) > 1) raise('medium', 'several product surfaces');

  return { riskClass, reasons: [...reasons].slice(0, 12), forbidden };
}
