import type { FixAnswer, Finding } from './answers.ts';
import type { Change } from './change.ts';
import type { ImprovementRiskAssessment, RunnerIssueBrief } from './contract.ts';

/**
 * Text a model wrote, made safe to post under the owner's name: it cannot notify anyone,
 * close another issue, load a picture or hide anything in a comment.
 */
export function plainMarkdown(text: string): string {
  return text
    .replaceAll('<', '&lt;')
    .replace(/!\[/g, '\\![')
    .replace(/@(?=[A-Za-z0-9])/g, '@\u200b')
    .replace(/#(?=\d)/g, '&#35;')
    .replace(/https?:\/\//gi, (scheme) => scheme.replace(':', '&#58;'));
}

export interface PullRequestFacts {
  readonly issue: RunnerIssueBrief;
  readonly answer: FixAnswer;
  readonly change: Change;
  readonly risk: ImprovementRiskAssessment;
  /** One line for each kind of check, with its real result. */
  readonly checks: readonly string[];
  readonly regressionTests: readonly string[];
  readonly notes: readonly Finding[];
}

const TELLS = /security/i;

function code(text: string): string {
  return `\`${text.replaceAll('`', "'")}\``;
}

function bullets(lines: readonly string[]): string {
  return lines.map((line) => `- ${line}`).join('\n');
}

/**
 * The body is public, or may be one day. It holds the engineer's own account of the change and
 * what the runner measured, and never the report or the description made from it. For a security
 * problem it holds no account either, and nothing in it says why.
 */
export function pullRequestBody(facts: PullRequestFacts): string {
  const { issue, answer, change, risk } = facts;
  const secret = issue.kind === 'security';
  const reasons = risk.reasons.filter((reason) => !TELLS.test(reason));
  const sections = [
    `Fixes the problem recorded as ${issue.ref}.`,
    secret
      ? 'The cause and the change are written down in the improvement console.'
      : `## Cause\n\n${plainMarkdown(answer.rootCause)}\n\n## Change\n\n${plainMarkdown(answer.summary)}`,
    `## Files\n\n${bullets(change.files.map(({ path, status }) => `${code(path)} (${status})`))}`,
    `## Checks run before this was opened\n\n${bullets(facts.checks)}`,
    facts.regressionTests.length > 0
      ? `Fails without the change, passes with it:\n\n${bullets(facts.regressionTests.map(code))}`
      : 'No test was shown to fail without the change.',
    `## Risk\n\n${[risk.riskClass, reasons.map(plainMarkdown).join('; ')].filter(Boolean).join(': ')}`,
  ];
  if (facts.notes.length > 0 && !secret) {
    const notes = facts.notes.map(
      ({ file, line, problem }) =>
        `${code(`${file}${line === null ? '' : `:${line}`}`)} ${plainMarkdown(problem)}`,
    );
    sections.push(`## Notes from the review\n\n${bullets(notes)}`);
  }
  sections.push('Written by an engineering agent and checked by the improvement runner.');
  return `${sections.join('\n\n')}\n`;
}
