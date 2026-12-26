import { normalizeRepositoryPath } from './contract.ts';
import type { InvestigationResult } from './contract.ts';
import { TaskFailed } from './errors.ts';

/**
 * A model's answer, read as data from outside. Not every engine can hold a model to a schema,
 * and the server refuses a body over its limits, so each field is checked and cut here.
 */

type Fields = Readonly<Record<string, unknown>>;

function fieldsOf(value: unknown): Fields {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TaskFailed('The model gave an answer in another form than asked for');
  }
  return value as Fields;
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max).trim() : '';
}

function textOrNull(value: unknown, max: number): string | null {
  return text(value, max) || null;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T {
  const found = allowed.find((candidate) => candidate === value);
  if (!found) throw new TaskFailed('The model gave an answer in another form than asked for');
  return found;
}

export function readInvestigation(value: unknown): InvestigationResult {
  const fields = fieldsOf(value);
  const rootCause = text(fields['rootCause'], 6_000);
  const evidence = list(fields['evidence'])
    .map((entry) => text(entry, 300))
    .filter((entry) => entry !== '')
    .slice(0, 20);
  if (!rootCause || evidence.length === 0) {
    throw new TaskFailed('The investigation ended without a finding and a place it was read in');
  }
  const confidence = Number(fields['confidence']);
  const files = list(fields['files'])
    .map((path) => normalizeRepositoryPath(text(path, 400)))
    .filter((path) => path !== null);
  return {
    outcome: oneOf(fields['outcome'], [
      'cause_found',
      'cannot_reproduce',
      'not_a_defect',
      'already_fixed',
    ]),
    rootCause,
    evidence,
    proposedChange: textOrNull(fields['proposedChange'], 6_000),
    files: [...new Set(files)].slice(0, 40),
    testPlan: textOrNull(fields['testPlan'], 6_000),
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0,
  };
}

export interface FixAnswer {
  readonly outcome: 'changed' | 'not_needed' | 'cannot_fix';
  readonly summary: string;
  readonly rootCause: string;
  readonly commitSubject: string;
  readonly noTestReason: string | null;
}

export function readFix(value: unknown): FixAnswer {
  const fields = fieldsOf(value);
  const summary = text(fields['summary'], 3_000);
  const rootCause = text(fields['rootCause'], 3_000);
  if (!summary || !rootCause) throw new TaskFailed('The model did not say what it did');
  return {
    outcome: oneOf(fields['outcome'], ['changed', 'not_needed', 'cannot_fix']),
    summary,
    rootCause,
    commitSubject: text(fields['commitSubject'], 200),
    noTestReason: textOrNull(fields['noTestReason'], 600),
  };
}

export interface Finding {
  readonly blocking: boolean;
  readonly file: string;
  readonly line: number | null;
  readonly problem: string;
  readonly why: string;
}

export function readReview(value: unknown): Finding[] {
  const findings = fieldsOf(value)['findings'];
  // An answer without the list is no review, and must not read as one that found nothing.
  if (!Array.isArray(findings)) throw new TaskFailed('The review ended without its findings');
  return findings.map((entry: unknown) => {
    const fields = fieldsOf(entry);
    const line = fields['line'];
    return {
      // Anything that is not plainly a note is treated as serious.
      blocking: fields['severity'] !== 'note',
      file: text(fields['file'], 400),
      line: typeof line === 'number' && Number.isInteger(line) ? line : null,
      problem: text(fields['problem'], 600),
      why: text(fields['why'], 1_000),
    };
  });
}

export function describeFindings(findings: readonly Finding[]): string {
  return findings
    .map(
      ({ file, line, problem, why }) =>
        `${file}${line === null ? '' : `:${line}`}: ${problem} ${why}`,
    )
    .join('\n');
}
