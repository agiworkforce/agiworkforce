import type { RunnerIssueBrief } from './contract.ts';

const MAX_SUBJECT = 100;
const TYPES = 'build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test';
const SUBJECT = new RegExp(`^(${TYPES})(\\([a-z0-9][a-z0-9/_-]*\\))?: \\S`);

/**
 * The repository's commitlint takes small letters, a known type and at most 100 characters.
 * A subject that cannot be made to fit is replaced by a plain one. A security problem always
 * gets the plain one, because the commit is public before the fix is live.
 */
export function commitSubject(proposed: string, issue: RunnerIssueBrief): string {
  const plain = `fix: correct the problem recorded as ${issue.ref.toLowerCase()}`;
  if (issue.kind === 'security') return plain;
  const subject = (proposed.split('\n')[0] ?? '')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/[.\s]+$/, '');
  return SUBJECT.test(subject) && subject.length <= MAX_SUBJECT ? subject : plain;
}

export function commitMessage(subject: string, issue: RunnerIssueBrief): string {
  return `${subject}\n\nRefs ${issue.ref}\n`;
}
