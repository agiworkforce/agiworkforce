import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  assessChangeRisk,
  FORBIDDEN_PATHS,
  isTestPath,
  normalizeRepositoryPath,
  riskIsWithin,
  riskNow,
} from '../improvement-risk';

const ROOT = resolve(import.meta.dirname, '../../../../..');

function riskOf(...files: string[]) {
  return assessChangeRisk({ files }).riskClass;
}

describe('assessChangeRisk', () => {
  it('lets a help article and one component through as low risk', () => {
    expect(riskOf('apps/web/content/support/voice.md')).toBe('low');
    expect(riskOf('apps/web/features/chat/components/Composer/ComposerFooter.tsx')).toBe('low');
  });

  it('treats a file no rule names as medium, never low', () => {
    expect(riskOf('apps/web/features/chat/hooks/use-attachments.ts')).toBe('medium');
    expect(riskOf('some/new/place/file.ts')).toBe('medium');
  });

  it.each([
    'apps/web/lib/billing/refund-requests.ts',
    'apps/web/app/api/auth/device/code/route.ts',
    'apps/web/features/auth/components/LoginForm.tsx',
    'apps/web/lib/services/credit-call-life.ts',
    'apps/web/lib/server/account-erasure.ts',
    'apps/web/app/privacy/page.tsx',
    'apps/web/proxy.ts',
    'packages/ai/routing/src/index.ts',
    'packages/platform/identity/src/index.ts',
    'apps/web/package.json',
    'apps/web/features/settings/components/BillingSection.tsx',
    'apps/mobile/src/features/account/deleteAccountFlow.ts',
    'apps/web/features/admin/components/UpgradeAccessPanel.tsx',
  ])('needs a person for %s', (file) => {
    expect(riskOf(file)).toBe('high');
  });

  // From the review of 2026-12-26: each of these was medium or low.
  it.each([
    'apps/web/app/api/settings/password/route.ts',
    'apps/web/app/api/checkout/route.ts',
    'apps/web/lib/connectors/oauth-store.ts',
    'apps/web/lib/developer-api/webhook-signature.ts',
    'apps/web/app/admin/staff/staff-page-access.ts',
    'apps/web/lib/feature-flags/platform-levers.ts',
    'apps/web/lib/rate-limit.ts',
    'apps/web/features/settings/components/Settings/PasswordEditor.tsx',
    'apps/web/app/api/developers/webhooks/[endpointId]/test/route.ts',
  ])('needs a person for %s, which is there today', (file) => {
    expect(existsSync(resolve(ROOT, file))).toBe(true);
    expect(riskOf(file)).toBe('high');
  });

  it('gives a test of sensitive code the class of what it tests', () => {
    expect(riskOf('apps/web/lib/billing/__tests__/refund-requests.test.ts')).toBe('high');
    expect(riskOf('apps/web/features/chat/components/__tests__/Composer.test.tsx')).toBe('low');
  });

  it.each([
    'AGENTS.md',
    'apps/web/CLAUDE.md',
    '.github/workflows/ci.yml',
    '.claude/settings.json',
    'scripts/check-secrets.mjs',
    'scripts/config/admin-route-guards-baseline.json',
    'pnpm-lock.yaml',
    'infrastructure/self-host/live.sh',
    'apps/web/.env.example',
    'apps/web/db/neon/0001_init.sql',
    'apps/web/lib/improvement/issue-service.ts',
    'tools/improvement-runner/src/index.mjs',
    'apps/web/lib/prompts/improvement-analyst-prompt.ts',
    'apps/web/features/improvement/lib/labels.ts',
    'docs/specs/product-improvement-engine/README.md',
    'docs/standards/working-method.md',
    'docs/agent-context/lanes.json',
    '.npmrc',
    'packages/contracts/cloud-contracts/src/improvement-risk.ts',
  ])('stops an agent that edits %s', (file) => {
    const { forbidden, riskClass } = assessChangeRisk({ files: [file] });
    expect(forbidden.map((entry) => entry.path)).toEqual([file]);
    expect(riskClass).toBe('high');
  });

  it('cannot be walked around with another spelling of the path', () => {
    for (const file of [
      './AGENTS.md',
      '.github//workflows/ci.yml',
      'apps/../AGENTS.md',
      '/etc/passwd',
      '.github\\workflows\\ci.yml',
    ]) {
      expect(assessChangeRisk({ files: [file] }).forbidden).toHaveLength(1);
    }
  });

  it('raises a large change, a change with no named file and a change on several surfaces', () => {
    const page = 'apps/web/content/support/voice.md';
    expect(assessChangeRisk({ files: [page], linesChanged: 151 }).riskClass).toBe('medium');
    expect(assessChangeRisk({ files: [page], linesChanged: 801 }).riskClass).toBe('high');
    expect(assessChangeRisk({ files: [] }).riskClass).toBe('medium');
    expect(assessChangeRisk({ files: [page], surfaces: ['web', 'cli'] }).riskClass).toBe('medium');
  });

  it('keeps a security or money problem high whatever file it lands in', () => {
    for (const issueKind of ['security', 'account_billing']) {
      const page = 'apps/web/content/support/voice.md';
      expect(assessChangeRisk({ files: [page], issueKind }).riskClass).toBe('high');
    }
  });

  it('names forbidden files that exist, so a moved file does not silently lose its rule', () => {
    const anchors = [
      'AGENTS.md',
      '.claude/settings.json',
      '.github/workflows/ci.yml',
      '.husky/commit-msg',
      '.agi-guardian.yml',
      'skills-lock.json',
      'scripts/check-secrets.mjs',
      'infrastructure/self-host/live.sh',
      'pnpm-lock.yaml',
      'vercel.json',
      'apps/web/lib/improvement/issue-service.ts',
      'packages/contracts/cloud-contracts/src/improvement-risk.ts',
    ];
    for (const path of anchors) {
      expect(existsSync(resolve(ROOT, path)), path).toBe(true);
      expect(
        FORBIDDEN_PATHS.some((rule) => rule.pattern.test(path)),
        path,
      ).toBe(true);
    }
  });
});

/**
 * Every file of the repository as it is now. A rule is only as good as the names people give
 * their files, so a new file that a rule misses fails here and not in a merge nobody was
 * asked about.
 */
describe('the files of this repository', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\n')
    .filter((file) => file !== '');
  const classOf = (file: string) => {
    const { forbidden, riskClass } = assessChangeRisk({ files: [file] });
    return forbidden.length > 0 ? 'forbidden' : riskClass;
  };
  const classes = new Map(files.map((file) => [file, classOf(file)]));
  /** Without the folders that hold text, pictures and stored measurements alone. */
  const code = files.filter(
    (file) => !/^(docs|audit|knowledge-base|tools\/evals|examples|cookbook)\//.test(file),
  );
  const under = (pattern: RegExp, allowed: readonly string[]) =>
    files.filter((file) => pattern.test(file) && !allowed.includes(classes.get(file)!));

  it('is walked whole', () => {
    expect(files.length).toBeGreaterThan(20_000);
    for (const riskClass of ['low', 'medium', 'high', 'forbidden']) {
      expect([...classes.values()].filter((value) => value === riskClass).length).toBeGreaterThan(
        1_000,
      );
    }
  });

  // Written apart from the rules and looser than they are: a word anywhere in the path counts.
  it.each([
    ['sign-in', /sign-?in(?!g)|sign-?up|log-?in(?![a-z])|clerk|oauth|(^|\/)auth/i],
    ['passwords and second factors', /password|passkey|two-?factor|(^|\/)2fa|(^|[/-])mfa/i],
    ['sessions and tokens', /(^|[/-])sessions?[/.-]|tokens?[/.-]|jwt|credential|secret/i],
    ['money', /checkout|payment|billing|stripe|refund|invoice|subscription|pricing/i],
    ['webhooks', /webhook/i],
    ['staff access and permissions', /(^|\/)(admin|staff|operator)[/.-]|permission|staff-/i],
    ['limits and feature switches', /rate-?limit|quota|platform-lever|feature-flag|kill-switch/i],
    ['redaction and encryption', /redact|encrypt|decrypt|crypto/i],
    ['deletion of data', /erasure|deletion|delete-|purge/i],
    ['agent prompts', /(^|\/)prompts?\/|system-?prompt/i],
  ])('asks a person about %s', (_what, pattern) => {
    const matching = code.filter((file) => pattern.test(file));
    expect(matching.length).toBeGreaterThan(5);
    expect(matching.filter((file) => !['high', 'forbidden'].includes(classes.get(file)!))).toEqual(
      [],
    );
  });

  it('keeps agents out of their own rules, the checks and this engine', () => {
    const own =
      /(^|\/)(AGENTS|CLAUDE)\.md$|(^|\/)\.(claude|agents|codex|github)\/|^docs\/(standards|agent-context)\/|^\.husky\/|^\.[^/]+$|^scripts\/check-|(^|\/)(product-)?improvement\/|improvement-(runner|analyst|risk)|^apps\/web\/db\/neon\//;
    expect(files.filter((file) => own.test(file)).length).toBeGreaterThan(500);
    expect(under(own, ['forbidden'])).toEqual([]);
  });

  it('calls no endpoint, server code or build setting low, and nothing agents read first', () => {
    expect(
      under(
        /\/route\.tsx?$|^apps\/web\/(lib|app\/api)\/.*(?<!\.css)$|\.config\.[a-z]+$|package\.json$|^(crates|services|packages\/(platform|ai|tools))\/|^docs\/(?!marketing|research)|^knowledge-base\//,
        ['medium', 'high', 'forbidden'],
      ).filter((file) => !isTestPath(file)),
    ).toEqual([]);
  });

  it('calls no component low that signs people in or out, proves who they are or writes raw markup', () => {
    const risky =
      /@clerk\/|useSignOut|useSignIn|useStepUp|type="password"|SetInnerHTML=|sandbox="|['"`]\/api\/(billing|checkout|auth|account|admin)\b/;
    const components = files.filter(
      (file) => /\.tsx?$/.test(file) && classes.get(file) === 'low' && !isTestPath(file),
    );
    expect(components.length).toBeGreaterThan(300);
    expect(
      components.filter((file) => risky.test(readFileSync(resolve(ROOT, file), 'utf8'))),
    ).toEqual([]);
  });
});

describe('isTestPath', () => {
  it('takes no page or endpoint for a test because of the name of its folder', () => {
    const endpoint = 'apps/web/app/api/developers/webhooks/[endpointId]/test/route.ts';
    expect(existsSync(resolve(ROOT, endpoint))).toBe(true);
    expect(isTestPath(endpoint)).toBe(false);
    expect(isTestPath('apps/mobile/app/test/index.tsx')).toBe(false);
    expect(isTestPath('apps/cli/tests/named_models.rs')).toBe(true);
    expect(isTestPath('apps/web/app/api/feedback/route.test.ts')).toBe(true);
  });
});

describe('riskNow', () => {
  it('follows the kind the problem has now and never lowers what was stored', () => {
    expect(riskNow('low', 'bug')).toBe('low');
    expect(riskNow('low', 'security')).toBe('high');
    expect(riskNow('medium', 'account_billing')).toBe('high');
    expect(riskNow('high', 'bug')).toBe('high');
  });
});

describe('riskIsWithin', () => {
  it('lets nothing through at none and never high at medium', () => {
    expect(riskIsWithin('low', 'none')).toBe(false);
    expect(riskIsWithin('low', 'low')).toBe(true);
    expect(riskIsWithin('medium', 'low')).toBe(false);
    expect(riskIsWithin('high', 'medium')).toBe(false);
  });
});

describe('normalizeRepositoryPath', () => {
  it('refuses a path that leaves the repository', () => {
    expect(normalizeRepositoryPath('a/../../b')).toBeNull();
    expect(normalizeRepositoryPath('/a')).toBeNull();
    expect(normalizeRepositoryPath('')).toBeNull();
    expect(normalizeRepositoryPath('./a/./b')).toBe('a/b');
  });
});
