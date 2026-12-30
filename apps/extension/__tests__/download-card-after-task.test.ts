/**
 * A question about a download outlives a task that completed (EXT-DOWNLOAD-CLICK-APPROVAL-01): the card
 * that holds it, and the moments the worker takes it back.
 *
 * @vitest-environment jsdom
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { APPROVAL_TIMEOUT_MS } from '../src/features/computer-use/agentLoop';
import { sameManagedCloudOwner } from '../src/features/cloud-bridge/managedCloudAuthority';
import { APPROVAL_ARMING_DELAY_MS } from '../src/features/side-panel/approvalArming';
import { DownloadCards } from '../src/features/side-panel/downloadCards';

const here = dirname(fileURLToPath(import.meta.url));
const QUESTION = {
  type: 'AGI_CU_APPROVE_REQUEST',
  question: 'download',
  requestId: 'dl-1',
  runId: 'run-1',
  runGeneration: 1,
  tabId: 7,
  toolName: 'download_file',
  downloadName: 'report.csv',
  title: 'Download report.csv?',
  allowLabel: 'Download',
  description: 'A page started this download.',
};

function shown(reply: unknown = { success: true }) {
  const send = vi.fn(async (_message: object): Promise<unknown> => reply);
  const cards = new DownloadCards(send);
  expect(cards.ask(QUESTION, { show: (card) => document.body.append(card) })).toBe(true);
  vi.advanceTimersByTime(APPROVAL_ARMING_DELAY_MS);
  const press = async (name: string) => {
    document.querySelector<HTMLButtonElement>(`.sp-cu-approval-${name}`)!.click();
    await vi.advanceTimersByTimeAsync(0);
  };
  const report = (outcome: string) => cards.report({ requestId: 'dl-1', outcome });
  return { cards, send, press, report, text: () => document.body.textContent ?? '' };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('the card of a download', () => {
  it.each([
    ['saved', 'Saved report.csv'],
    ['not-again', "The download had already ended, and AGI couldn't fetch it again."],
    ['asked-again', 'on a new card'],
    ['failed', 'did not finish'],
    ['blocked', 'Its site is blocked'],
    ['late', 'Already saved'],
  ])('says after a yes that the file was %s', async (outcome, words) => {
    const { press, report, text } = shown();
    await press('allow');
    expect(text()).toContain('Downloading report.csv');
    report(outcome);
    expect(text()).toContain(words);
  });

  it('says when the worker no longer takes the answer', async () => {
    const { press, text } = shown({ success: false });
    await press('allow');
    expect(text()).toContain(
      'Too late to answer here. Check your downloads before you try again on the page.',
    );
  });

  it('says that nothing was saved after a no and after five minutes', async () => {
    const no = shown();
    await no.press('deny');
    expect(no.send).toHaveBeenCalledWith(expect.objectContaining({ allowed: false, denied: true }));
    expect(no.text()).toContain('Not saved: report.csv');
    document.body.replaceChildren();
    const late = shown();
    await vi.advanceTimersByTimeAsync(APPROVAL_TIMEOUT_MS);
    late.report('dropped');
    expect(late.text()).toContain('No answer came within 5 minutes');
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('goes, unanswered, when it is dismissed for its task alone', () => {
    const { cards, send } = shown();
    cards.dismiss('run-2');
    expect(cards.waitingFor('run-1')).toBe(true);
    cards.dismiss('run-1');
    expect(document.querySelector('.sp-cu-approval')).toBeNull();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ allowed: false }));
    expect(cards.waitingFor('run-1')).toBe(false);
  });

  it('is not hidden by the first-start notice', () => {
    const panel = readFileSync(join(here, '../src/side_panel.ts'), 'utf8');
    const rule = panel.match(
      /body:has\((\.sp-cu-approval[^)]*)\) #sp-onboarding-prompt \{([^}]*)\}/u,
    );
    expect(rule?.[2]).toContain('display: none');
    const { cards } = shown();
    expect(document.querySelector(rule![1]!)).not.toBeNull();
    cards.dismiss();
    expect(document.querySelector(rule![1]!)).toBeNull();
  });
});

describe('the moments the worker takes an open question back', () => {
  const A = { accountId: 'a', authIncarnation: 's' };
  const B = { accountId: 'b', authIncarnation: 's' };

  function worker(contexts: object[] = []) {
    const source = readFileSync(join(here, '../src/background.ts'), 'utf8');
    const program = ts.createSourceFile('b.ts', source, ts.ScriptTarget.Latest, true);
    const names = [
      'endDownloadQuestions',
      'cancelComputerUseIfAuthChanged',
      'settleClosedSidePanel',
    ];
    const functions = program.statements
      .filter((node) => ts.isFunctionDeclaration(node) && names.includes(node.name?.text ?? ''))
      .map((node) => node.getText(program));
    expect(functions).toHaveLength(names.length);
    const running = { authOwner: A, runId: 'running' };
    const done = { authOwner: A, runId: 'done' };
    const ended: string[] = [];
    const deps = {
      openDownloadQuestions: new Set(
        [running, done].map((lease) => ({ lease, endUnanswered: () => ended.push(lease.runId) })),
      ),
      computerUseStarts: { cancel: vi.fn() },
      computerUseRuns: { all: () => [], isCurrent: (lease: unknown) => lease === running },
      sameManagedCloudOwner,
      cancelActiveComputerUseRun: vi.fn(),
      chrome: { runtime: { getContexts: async () => contexts } },
      publishSidePanelPresence: vi.fn(),
      openSidePanelWindows: new Set(),
      endAllTaskSiteGrants: vi.fn(async () => undefined),
    };
    const compiled = ts.transpileModule(functions.join('\n'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText;
    // llm-guardrail-allow: executes repository-owned browser code inside this isolated test fixture.
    const api = new Function(...Object.keys(deps), `${compiled} return {${names.join(',')}};`)(
      ...Object.values(deps),
    ) as {
      cancelComputerUseIfAuthChanged(owner: typeof A | null): void;
      settleClosedSidePanel(windowId: number, documentId?: string): Promise<void>;
    };
    return { api, ended };
  }

  it.each([
    ['another account', B, ['running', 'done']],
    ['signing out', null, ['running', 'done']],
    ['the same account', A, []],
  ])('for %s', (_what, owner, expected) => {
    const { api, ended } = worker();
    api.cancelComputerUseIfAuthChanged(owner);
    expect(ended).toEqual(expected);
  });

  it('when the last panel closes, for a task that is done', async () => {
    const { api, ended } = worker();
    await api.settleClosedSidePanel(1, 'closing');
    expect(ended).toEqual(['done']);
    const other = worker([{ documentId: 'other', windowId: 2 }]);
    await other.api.settleClosedSidePanel(1, 'closing');
    expect(other.ended).toEqual([]);
  });
});
