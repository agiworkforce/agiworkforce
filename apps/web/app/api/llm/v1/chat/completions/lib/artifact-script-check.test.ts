import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  ARTIFACT_REPAIR_MISSING_NOTICE,
  artifactCheckNotice,
  artifactRepairDirective,
  artifactRepairsInTurn,
  checkArtifactPages,
  firstScriptSyntaxError,
  stepWasArtifactRepair,
} from './artifact-script-check';

const FIXTURES = join(__dirname, '..', '__tests__', 'fixtures');
// The pages exactly as the turns streamed them, marker line first.
const W06_DASHBOARD = readFileSync(
  join(FIXTURES, 'w06-dashboard-script-does-not-parse.html'),
  'utf8',
);
const W10_CALCULATOR = readFileSync(join(FIXTURES, 'w10-loan-calculator-works.html'), 'utf8');

function answerWith(page: string): string {
  return `The station and month filters update every KPI.\n\n\`\`\`html\n${page.trim()}\n\`\`\`\n`;
}

describe('checkArtifactPages', () => {
  it('catches the W06 dashboard at the line the browser reported', () => {
    const check = checkArtifactPages(answerWith(W06_DASHBOARD));

    expect(check.checked).toBe(1);
    expect(check.failures).toEqual([
      expect.objectContaining({ line: 113, message: "Unexpected identifier 'ofPlaceholder'" }),
    ]);
  });

  it('passes the working W10 calculator untouched', () => {
    expect(checkArtifactPages(answerWith(W10_CALCULATOR))).toEqual({ checked: 1, failures: [] });
  });

  it('checks nothing in an answer without a page', () => {
    expect(checkArtifactPages('Here is the plan.\n\n```js\nconst a = ;\n```\n')).toEqual({
      checked: 0,
      failures: [],
    });
  });
});

describe('firstScriptSyntaxError', () => {
  it('checks function bodies the engine would compile lazily', () => {
    expect(firstScriptSyntaxError('<script>\nfunction later() { return 1 +; }\n</script>')).toEqual(
      { line: 2, message: "Unexpected token ';'" },
    );
  });

  it('skips scripts the page does not parse as classic inline JavaScript', () => {
    const page = [
      '<script type="module">import x from "./x.js"; export default x;</script>',
      '<script type="application/json">{ "not": js }</script>',
      '<script src="https://cdn.jsdelivr.net/npm/chart.js">ignored body (</script>',
      '<script type="text/babel">const a = <div/>;</script>',
      '<!-- <script>broken (</script> -->',
      '<script>document.title = "ok";</script>',
    ].join('\n');
    expect(firstScriptSyntaxError(page)).toBeNull();
  });

  it('never runs the script it checks', () => {
    const marker = '__artifactCheckRan';
    firstScriptSyntaxError(`<script>globalThis.${marker} = true;</script>`);
    expect((globalThis as Record<string, unknown>)[marker]).toBeUndefined();
  });
});

describe('the repair step', () => {
  const failures = checkArtifactPages(answerWith(W06_DASHBOARD)).failures;

  it('counts repair steps from the thread, so a resumed run keeps the bound', () => {
    const thread = [
      { role: 'user', content: 'Build an interactive dashboard' },
      { role: 'assistant', content: answerWith(W06_DASHBOARD) },
      { role: 'user', content: artifactRepairDirective(failures) },
    ];
    expect(artifactRepairsInTurn(thread)).toBe(1);
    expect(stepWasArtifactRepair(thread)).toBe(true);
    expect(stepWasArtifactRepair(thread.slice(0, 2))).toBe(false);
  });

  it('names the error for the model and for the user', () => {
    expect(artifactRepairDirective(failures)).toContain('line 113');
    expect(artifactCheckNotice(failures)).toContain('will not run as written');
    expect(artifactCheckNotice(failures)).toContain('line 113');
    expect(ARTIFACT_REPAIR_MISSING_NOTICE).toContain('will not run as written');
  });
});
