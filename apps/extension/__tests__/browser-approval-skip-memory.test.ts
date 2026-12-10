import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/side_panel.ts'),
  'utf8',
);
const program = ts.createSourceFile('side_panel.ts', source, ts.ScriptTarget.Latest, true);
const approval = program.statements.find(
  (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'showInlineBrowserApproval',
);
const body = approval?.getText(program) ?? '';

describe('a skipped browser approval within one request', () => {
  it('is answered no without a new card when the same approval comes back', () => {
    const checked = body.indexOf(
      'skippedBrowserApprovalsByTurn.get(run.messageId)?.has(skippedKey)',
    );
    const card = body.indexOf('buildBrowserApprovalCard(');
    expect(checked).toBeGreaterThan(-1);
    expect(checked).toBeLessThan(card);
    expect(body.slice(checked, card)).toContain('deny();');
  });

  it('is remembered only when the user skips, and never for file uploads', () => {
    expect(body).toContain("decision === 'skip' && skippedKey");
    expect(body).toContain("toolName === 'upload_file' || message['question'] === 'download'");
  });
});
