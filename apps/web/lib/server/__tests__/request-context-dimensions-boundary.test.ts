import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * D-2026-12-08-14: device class and operating system are read from headers the caller sets, so
 * they steer rollouts and statistics and decide nothing about money, access or security. This
 * lists, by name, every source file that may mention them. A new file that does needs a reason
 * in review; it can never be a billing, entitlement, credit, auth or access path.
 */
const ADVISORY_ALLOWED = new Map<string, string>([
  ['lib/advisory-dimensions.ts', 'the vocabulary'],
  ['lib/server/request-context-dimensions.ts', 'the derivation'],
  ['lib/server/product-analytics.ts', 'stores the two labels beside a consented analytics event'],
  ['app/api/analytics/events/route.ts', 'the one ingestion that holds the request'],
  ['lib/feature-flags/flag-definition.ts', 'the condition names a rule may carry'],
  ['lib/feature-flags/evaluate-flags.ts', 'matches a rule condition against the subject'],
  ['lib/feature-flags/flag-evaluation-service.ts', 'builds the subject from the request'],
  ['lib/feature-flags/advisory-flag-scope.ts', 'withholds the dimensions from owned flags'],
  ['features/admin/services/usage-breakdown.ts', 'counts consented events by the stored label'],
  ['features/admin/components/FeatureFlagsPanel.tsx', 'names the two conditions in the editor'],
]);

const FORBIDDEN_AREA =
  /billing|entitle|credit|stripe|purchase|payment|subscription|auth|session|security|access|permission|policy|limit|quota|capability-gate|kill-switch|rollout-rings|platform-lever|routing/i;

/** `deviceClass` alone is not matched: the mobile feedback payload names an unrelated field of that name. */
const MENTION =
  /request-context-dimensions|advisory-dimensions|AdvisoryRequestDimensions|deriveAdvisoryRequestDimensions|\bdeviceClasses\b|\boperatingSystems\b|\bsubject\.(?:deviceClass|os)\b|\bdimensions\.(?:deviceClass|os)\b|client_device_class|client_os\b/;

const SKIPPED_DIRECTORIES = new Set(['node_modules', '.next', 'public', 'db', 'coverage', 'e2e']);

function sourceFiles(directory: string, found: string[] = []): string[] {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name) && entry.name !== '__tests__') {
        sourceFiles(path.join(directory, entry.name), found);
      }
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name)) {
      found.push(path.join(directory, entry.name));
    }
  }
  return found;
}

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const relative = (file: string) => path.relative(ROOT, file).split(path.sep).join('/');

describe('advisory request dimensions stay out of every decision path', () => {
  const files = sourceFiles(ROOT);
  const mentioning = files.filter((file) => MENTION.test(fs.readFileSync(file, 'utf8')));

  it('reads the source tree', () => {
    expect(files.length).toBeGreaterThan(500);
    expect(mentioning.length).toBeGreaterThan(0);
  });

  it('is mentioned only by the files listed with a reason', () => {
    const unexpected = mentioning.map(relative).filter((file) => !ADVISORY_ALLOWED.has(file));
    expect(unexpected).toEqual([]);
  });

  it('lists only files that exist and still mention it', () => {
    const present = new Set(mentioning.map(relative));
    expect([...ADVISORY_ALLOWED.keys()].filter((file) => !present.has(file))).toEqual([]);
  });

  it('never lists a billing, entitlement, credit, auth, access or routing path', () => {
    const forbidden = [...ADVISORY_ALLOWED.keys()].filter((file) => FORBIDDEN_AREA.test(file));
    expect(forbidden).toEqual([]);
  });

  it('keeps the owned-flag scope the only way the evaluator is called outside the service', () => {
    const callers = files
      .filter((file) => /\bevaluateFlags\(/.test(fs.readFileSync(file, 'utf8')))
      .map(relative)
      .sort();
    expect(callers).toEqual([
      'lib/feature-flags/advisory-flag-scope.ts',
      'lib/feature-flags/evaluate-flags.ts',
      'lib/feature-flags/inference-kill-switches.ts',
    ]);
  });
});
