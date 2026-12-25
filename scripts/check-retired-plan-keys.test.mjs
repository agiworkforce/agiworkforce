import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { RETIRED_PLAN_KEYS, findRetiredPlanKeys, scanFiles } from './check-retired-plan-keys.mjs';

test('finds every retired key spelled as a string literal', () => {
  for (const key of RETIRED_PLAN_KEYS) {
    assert.deepEqual(findRetiredPlanKeys(`    case '${key}':\n`), [{ line: 1, key }]);
    assert.deepEqual(findRetiredPlanKeys(`  "${key}" => Tier::Max,\n`), [{ line: 1, key }]);
  }
});

test('ignores a canonical key, a longer identifier, a comment and an assertion', () => {
  assert.deepEqual(findRetiredPlanKeys("case 'ultra':\n"), []);
  assert.deepEqual(findRetiredPlanKeys("const key = 'max_20x_monthly';\n"), []);
  assert.deepEqual(findRetiredPlanKeys("// 'hobby' was renamed to basic\n"), []);
  assert.deepEqual(findRetiredPlanKeys('assert_eq!(parse_tier_str("hobby"), None);\n'), []);
  assert.deepEqual(findRetiredPlanKeys("expect(parse('pro_plus')).toBeNull();\n"), []);
});

test('finds the removed Basic plan wherever it is used as a plan', () => {
  for (const text of [
    "if (planTier === 'basic') return 8;\n",
    "const plan = 'basic';\n",
    "const PAID = ['basic', 'premium'];\n",
    '  "basic" | "premium" => Tier::Paid,\n',
    "  basic: 'low',\n  premium: 'normal',\n",
    "  'free',\n  'basic',\n  'max',\n",
  ]) {
    assert.deepEqual(
      findRetiredPlanKeys(text).map((hit) => hit.key),
      ['basic'],
      text,
    );
  }
});

test('leaves the ordinary word alone', () => {
  for (const text of [
    "chrome.notifications.create({ type: 'basic', title });\n",
    '    "search_depth": "basic",\n',
    "export type PostProcessingMode = 'ai' | 'basic' | 'none';\n",
    'use crate::basic::list_worktree_entries;\n',
    "// The 'basic' plan ended on 2026-12-24.\n",
  ]) {
    assert.deepEqual(findRetiredPlanKeys(text), [], text);
  }
});

test('scans product code and skips tests and the migration chain', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'retired-plan-keys-'));
  const write = (relative, text) => {
    mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    writeFileSync(path.join(root, relative), text);
  };
  write('packages/contracts/types/src/plan.ts', "if (tier === 'pro_plus') return 'max';\n");
  write('packages/contracts/types/src/__tests__/plan.test.ts', "parse('pro_plus');\n");
  write('apps/web/db/neon/0442_canonical_plan_keys.sql', "where plan_tier = 'hobby';\n");
  write('docs/notes.ts', "'hobby'\n");

  const violations = scanFiles({
    repoRoot: root,
    files: [
      'packages/contracts/types/src/plan.ts',
      'packages/contracts/types/src/__tests__/plan.test.ts',
      'apps/web/db/neon/0442_canonical_plan_keys.sql',
      'docs/notes.ts',
    ],
  });

  assert.deepEqual(violations, [
    { file: 'packages/contracts/types/src/plan.ts', line: 1, key: 'pro_plus' },
  ]);
});
