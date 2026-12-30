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
  [
    'lib/server/restricted-user-export-reader.ts',
    'hands a person the two labels stored about them in their own export',
  ],
]);

const FORBIDDEN_AREA =
  /billing|entitle|credit|stripe|purchase|payment|subscription|auth|session|security|access|permission|policy|limit|quota|capability-gate|kill-switch|rollout-rings|platform-lever|routing/i;

/**
 * Names that mean the advisory dimensions wherever they appear, on any variable: the
 * vocabulary modules, the rule conditions, the stored columns.
 */
const UNAMBIGUOUS =
  /request-context-dimensions|advisory-dimensions|AdvisoryRequestDimensions|deriveAdvisoryRequestDimensions|\bdeviceClasses\b|\boperatingSystems\b|client_device_class|client_os\b/;

/**
 * The types and modules that carry the two fields: a flag subject, a rule's conditions and the
 * derived dimensions. A file that imports one of them, by any path and under any local name,
 * has the type in hand, so reading `deviceClass` or `os` off ANY value there is reading the
 * dimension, whatever the variable is called. (The mobile feedback payload names an unrelated
 * `deviceClass` and imports none of these, so it stays out.)
 */
const CARRIER_IMPORT =
  /import[^;]*?\b(?:FlagSubject|FlagCondition[A-Za-z]*|FlagRule|FlagDefinition(?:Input)?|AdvisoryRequestDimensions|AdvisoryDeviceClass|AdvisoryOperatingSystem|TargetableDeviceClass|TargetableOperatingSystem)\b[^;]*?from|from\s+['"][^'"]*(?:evaluate-flags|flag-definition|advisory-dimensions|request-context-dimensions|advisory-flag-scope)['"]/;

/** Reading or naming either field on a value of any name: `x.os`, `x?.deviceClass`, `x['os']`, `{ os } = x`, `{ deviceClass: 'desktop' }`. */
const FIELD_ACCESS =
  /\??\.\s*(?:deviceClass|os)\b|\[\s*['"](?:deviceClass|os)['"]\s*\]|\{[^{}]*\b(?:deviceClass|os)\b[^{}]*\}\s*(?:=|:\s*\w)|\b(?:deviceClass|os)\s*\??:/;

export function mentionsAdvisoryDimensions(source: string): boolean {
  if (UNAMBIGUOUS.test(source)) return true;
  return (
    CARRIER_IMPORT.test(source) &&
    FIELD_ACCESS.test(source.replace(/\bimport\s+[^;]*?from\s+['"][^'"]+['"];?/g, ''))
  );
}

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
  const mentioning = files.filter((file) =>
    mentionsAdvisoryDimensions(fs.readFileSync(file, 'utf8')),
  );

  it('follows the type: a read of either field under any variable name is a mention', () => {
    const carrier = "import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';\n";
    for (const body of [
      'const c = request.deviceClass;',
      'const c = who?.os;',
      "const c = who['os'];",
      'const { os } = anything;',
      'const { deviceClass: d } = anything;',
      "const made = { deviceClass: 'mobile' };",
    ]) {
      expect(mentionsAdvisoryDimensions(carrier + body), body).toBe(true);
    }
    // The same text with none of the types in hand is a different field, as in the feedback payload.
    expect(mentionsAdvisoryDimensions('const c = request.deviceClass;')).toBe(false);
    expect(mentionsAdvisoryDimensions(carrier + 'const c = subject.userId;')).toBe(false);
    // A rule's condition names and the stored columns are mentions in any file.
    expect(mentionsAdvisoryDimensions('const c = rule.conditions.deviceClasses;')).toBe(true);
    expect(mentionsAdvisoryDimensions('select client_os from t')).toBe(true);
  });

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
