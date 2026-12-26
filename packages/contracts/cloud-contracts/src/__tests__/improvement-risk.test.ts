import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  assessChangeRisk,
  FORBIDDEN_PATHS,
  normalizeRepositoryPath,
  riskIsWithin,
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
