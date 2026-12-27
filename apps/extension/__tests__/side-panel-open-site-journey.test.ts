import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { refersToPageSelection } from '../src/features/side-panel/pageSharing';

const source = readFileSync(resolve(process.cwd(), 'src/side_panel.ts'), 'utf8');
const program = ts.createSourceFile('side_panel.ts', source, ts.ScriptTarget.Latest, true);

function declaration(name: string): string {
  const node = program.statements.find(
    (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === name,
  );
  if (!node) throw new Error(`Production function ${name} was not found`);
  return node.getText(program);
}

describe('a message that points at the selection', () => {
  it('is recognised from the words people use', () => {
    for (const text of [
      'explain the text I have selected',
      'Explain the highlighted paragraph',
      'what does my selection mean?',
      'summarize the selected text',
      'translate this selection',
    ]) {
      expect(refersToPageSelection(text), text).toBe(true);
    }
    for (const text of ['summarize this page', 'what is selection bias?', 'hello']) {
      expect(refersToPageSelection(text), text).toBe(false);
    }
  });

  it('reads the selection from the page the turn shares and marks it for the model', () => {
    const turn = declaration('continueTurn');
    expect(turn).toContain('refersToPageSelection(payload.prompt)');
    expect(turn).toContain('selectionOnSharedPage(capture.source)');
    expect(turn).toContain("fencedToolResult('selected_text', selected)");
    // The selection is read only after the page itself was read through the gate.
    expect(turn.indexOf('selectionOnSharedPage(capture.source)')).toBeGreaterThan(
      turn.indexOf('payload.pageText = pageText;'),
    );
  });

  it('reads it from the same tab and address, never from a form field', () => {
    const read = declaration('selectionOnSharedPage');
    expect(read).toContain('target: { tabId: source.tabId }');
    expect(read).toContain("selection === 'form-field'");
    expect(read).toContain('if (tab.url !== source.url) return null;');
  });
});

describe('the first browser task after the worker was idle', () => {
  it('reads the one approval to work on websites before deciding, instead of refusing the site', () => {
    const worker = readFileSync(resolve(process.cwd(), 'src/background.ts'), 'utf8');
    const start = worker.indexOf('const siteAllowlistReady: Promise<void> = Promise.all([');
    const ready = worker.slice(start, worker.indexOf('.finally(() => {', start));
    expect(ready).toContain('readAllSitesApproval()');
    expect(ready).toContain('allSitesApprovalCache = approved;');
    expect(worker).not.toMatch(/void readAllSitesApproval\(\)\.then/u);
  });
});

describe('a new chat whose first send failed offline', () => {
  const payload = declaration('managedTurnPersistencePayload');

  function run(cloudSync: Record<string, unknown> | undefined): Record<string, unknown> {
    const compiled = ts.transpileModule(`${payload}\nreturn managedTurnPersistencePayload;`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    });
    // llm-guardrail-allow: executes repository-owned payload code inside this isolated fixture.
    const fn = new Function(
      '_ctx',
      'assistantCloudIdByStreamId',
      'activePersistenceEntry',
      'UUID_PATTERN',
      'cloudMirroringEnabledSnapshot',
      compiled.outputText,
    )(
      { temporaryChat: false },
      new Map([['stream-1', '7b8c3d2e-1f4a-4b5c-8d9e-0a1b2c3d4e5f']]),
      cloudSync ? { cloudSync } : undefined,
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      () => true,
    ) as (streamId: string) => Record<string, unknown>;
    return fn('stream-1');
  }

  const minted = '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';

  it('does not name a cloud id the server has never created, so Retry is not refused', () => {
    expect(
      run({ conversationId: minted, createAcknowledged: false, state: 'error' }),
    ).not.toHaveProperty('conversationId');
  });

  it('names the cloud id once the server acknowledged the create', () => {
    expect(
      run({ conversationId: minted, createAcknowledged: true, organizationId: 'org_1' }),
    ).toMatchObject({ conversationId: minted });
    expect(run({ conversationId: minted, organizationId: 'org_1' })).toMatchObject({
      conversationId: minted,
    });
  });
});
