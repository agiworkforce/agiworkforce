/** @vitest-environment node */
import {
  approvalWording,
  isolatedQuote,
  labelFromSignature,
} from '../src/features/computer-use/approvalWording';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  approvalRequirement,
  describeApprovalReason,
  readsWithoutActing,
  type ActionApprovalRequirement,
} from '../src/features/computer-use/approvalPolicy';
import {
  actionNeedsApproval,
  consentAskedFor,
  decideBeforeAction,
  APPROVED_ON_CARD,
  ownWordsAllow,
  submitAskedFor,
  type BrowserPermissionMode,
} from '../src/features/computer-use/askBeforeActing';
import { userAuthoredGoalText } from '../src/features/computer-use/chatBrowserTools';
import { asksInAutoMode } from '../src/features/computer-use/crucialActions';
import { describeComputerUseAction } from '../src/features/computer-use/describeAction';
import { APPROVAL_TIMEOUT_MS } from '../src/features/computer-use/agentLoop';
import type { DownloadReply } from '../src/features/computer-use/clickDownloadWatch';
import { normalizeApprovedSiteOrigin } from '../src/features/options/site-allowlist';
import { isTrustedExtensionPageSender } from '../src/background/policy';
import {
  parseBrowserUploadBinding,
  parseBrowserUploadedFilesMetadata,
  sameBrowserUploadBinding,
} from '../src/features/computer-use/userFileUpload';

const extensionId = 'ldfbegeiejcnnmfjlapffgoolhfkamjk';
const PAGE = 'https://shop.example/cart';
const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/background.ts'),
  'utf8',
);
const program = ts.createSourceFile('background.ts', source, ts.ScriptTarget.Latest, true);
const declarations = new Map<string, ts.VariableDeclaration>();
function collect(node: ts.Node): void {
  if (
    ts.isVariableDeclaration(node) &&
    ts.isIdentifier(node.name) &&
    ['approvedUploadFiles', 'onBeforeAction', 'askAboutDownload'].includes(node.name.text)
  )
    declarations.set(node.name.text, node);
  ts.forEachChild(node, collect);
}
collect(program);

type OnBeforeAction = (
  tool: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
  requirement: ActionApprovalRequirement,
) => Promise<boolean>;

function harness(initialMode: BrowserPermissionMode, siteApproved = true, goal = '') {
  let permissionMode = initialMode;
  let runCurrent = true;
  const released = vi.fn();
  const openDownloadQuestions = new Set<{ endUnanswered: () => void }>();
  let selectorSignatures: string[] = [];
  const pendingComputerUseApprovals = new Map<
    string,
    (message: unknown, sender: unknown) => void
  >();
  const sent: Array<{ type: string; requestId: string; canAllowForTask: boolean }> = [];
  const lease = {
    runId: 'run-a',
    generation: 1,
    tabId: 17,
    authOwner: { accountId: 'account-a', authIncarnation: 'session-a' },
    controller: new AbortController(),
  };
  const dependencies = {
    lease,
    chrome: {
      runtime: {
        id: extensionId,
        getURL: (path: string) => `chrome-extension://${extensionId}${path}`,
      },
      tabs: { get: async () => ({ url: PAGE }) },
    },
    pendingComputerUseApprovals,
    APPROVAL_TIMEOUT_MS,
    liveMode: {
      refresh: async () => permissionMode,
      get current() {
        return permissionMode;
      },
    },
    asksInAutoMode,
    // What the worker reads to tell consent or a download the person asked for from one the model chose.
    consentAskedFor,
    ownWordsAllow,
    submitAskedFor,
    isolatedQuote,
    userAuthoredGoalText,
    cuGoal: goal,
    startedByModel: false,
    cuMsg: {} as { userRequest?: unknown },
    allowedForTask: new Set<string>(),
    readsWithoutActing,
    actionNeedsApproval,
    decideBeforeAction,
    normalizeApprovedSiteOrigin,
    originApprovedForBrowserControl: async () => siteApproved,
    computerUseRuns: { isCurrent: () => runCurrent },
    assertComputerUseOwnership: async () => 'owned-token',
    getTargetSignature: async () => null,
    parseBrowserUploadBinding,
    parseBrowserUploadedFilesMetadata,
    sameBrowserUploadBinding,
    isTrustedExtensionPageSender,
    sendComputerUseLifecycle: (message: unknown) => sent.push(message as (typeof sent)[number]),
    openDownloadQuestions,
    beginScheduledTaskHeartbeat: () => released,
    callerTask: undefined,
    broadcastComputerUseForCurrentRun: (_lease: unknown, message: unknown) =>
      sent.push(message as (typeof sent)[number]),
    describeComputerUseAction,
    describeApprovalReason,
    approvalWording,
    labelFromSignature,
    getFocusedFieldSignature: async () => null,
    getSelectorMatchSignatures: async () => selectorSignatures,
    notifyBrowserTask: vi.fn(async () => true),
    notificationTarget: undefined,
  };
  const snippet = [...declarations.values()]
    .map((node) => `const ${node.getText(program)};`)
    .join('\n');
  const compiled = ts.transpileModule(
    `let completed = false;\n${snippet}
     return { onBeforeAction, askAboutDownload, complete: () => { completed = true; } };`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
  );
  // llm-guardrail-allow: executes repository-owned browser code inside this isolated test fixture.
  const built = new Function(...Object.keys(dependencies), compiled.outputText)(
    ...Object.values(dependencies),
  ) as {
    onBeforeAction: OnBeforeAction;
    askAboutDownload: (
      question: { name: string; host: string; code: boolean },
      signal?: AbortSignal,
    ) => Promise<DownloadReply>;
    complete: () => void;
  };
  const { onBeforeAction } = built;
  const askAboutDownload = async (
    ...asked: Parameters<typeof built.askAboutDownload>
  ): Promise<string> => {
    const reply = await built.askAboutDownload(...asked);
    return typeof reply === 'string' ? reply : reply.answer;
  };

  const decide = (toolName: string, args: Record<string, unknown>, targetSignature?: string) =>
    onBeforeAction(
      toolName,
      args,
      lease.controller.signal,
      approvalRequirement({ toolName, args, pageUrl: PAGE, targetSignature }),
    );
  const answer = (allowed: boolean, forTask = false, denied = false) => {
    const request = sent.at(-1)!;
    pendingComputerUseApprovals.get(request.requestId)?.(
      {
        type: 'AGI_CU_APPROVE_RESPONSE',
        requestId: request.requestId,
        allowed,
        forTask,
        ...(denied ? { denied: true } : {}),
      },
      { id: extensionId, url: `chrome-extension://${extensionId}/src/side_panel.html` },
    );
  };
  const setMode = (next: BrowserPermissionMode) => {
    permissionMode = next;
  };
  const endRun = () => {
    runCurrent = false;
  };
  const matchSelector = (signatures: string[]) => {
    selectorSignatures = signatures;
  };
  return {
    matchSelector,
    decide,
    answer,
    sent,
    setMode,
    endRun,
    askAboutDownload,
    askForReply: built.askAboutDownload,
    completeRun: () => {
      runCurrent = false;
      built.complete();
    },
    released,
    openDownloadQuestions,
    pending: pendingComputerUseApprovals,
  };
}

const SITE_TOOL = { name: 'save_draft', arguments: {} };

// D-2026-12-12-02: in Auto a download the task starts proceeds, asked for or not, except a file that
// can run code, which asks anyway; Ask first asks. Run through the worker's real `onBeforeAction`.
describe('production browser approval of a download', () => {
  const ASKED = 'Download the PDF of my statement';
  const pdf = { url: 'https://shop.example/statement.pdf' };

  it('downloads a document in Auto without a request, asked for or not', async () => {
    for (const goal of [ASKED, 'Summarize this page']) {
      const test = harness('auto', true, goal);
      await expect(test.decide('download_file', pdf)).resolves.toBe(true);
      expect(test.sent, goal).toHaveLength(0);
    }
  });

  it('asks first for a download in Ask first', async () => {
    const test = harness('ask', true, ASKED);
    const decision = test.decide('download_file', pdf);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    test.answer(true);
    await expect(decision).resolves.toBe(APPROVED_ON_CARD);
  });

  it('downloads a program the person asked for, and asks for one nobody asked for', async () => {
    for (const url of [
      'https://shop.example/setup.exe',
      'https://shop.example/get?file=tool.msi',
    ]) {
      const asked = harness('auto', true, ASKED);
      await expect(asked.decide('download_file', { url })).resolves.toBe(true);
      expect(asked.sent, url).toHaveLength(0);
      const test = harness('auto', true, 'Summarize this page');
      const decision = test.decide('download_file', { url });
      await vi.waitFor(() => expect(test.sent, url).toHaveLength(1));
      test.answer(true);
      await expect(decision).resolves.toBe(APPROVED_ON_CARD);
    }
  });

  it('does not download in YOLO, which does not ask', async () => {
    const test = harness('yolo', true, ASKED);
    await expect(test.decide('download_file', pdf)).resolves.toBe(false);
    expect(test.sent).toHaveLength(0);
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('production browser approval honors the per-call contract in every mode', () => {
  it('Auto, the default, acts on ordinary steps without a prompt', async () => {
    const test = harness('auto');
    await expect(test.decide('navigate', { url: 'https://shop.example/help' })).resolves.toBe(true);
    await expect(test.decide('click', { index: 3 }, 'a|link|||Shipping details')).resolves.toBe(
      true,
    );
    await expect(test.decide('open_tab', { url: 'https://shop.example/jobs' })).resolves.toBe(true);
    expect(test.sent).toHaveLength(0);
  });

  it('Auto closes a tab without a prompt and Ask first asks', async () => {
    const auto = harness('auto');
    await expect(auto.decide('close_tab', { tabId: 7 })).resolves.toBe(true);
    expect(auto.sent).toHaveLength(0);
    const ask = harness('ask');
    const decision = ask.decide('close_tab', { tabId: 7 });
    await vi.waitFor(() => expect(ask.sent).toHaveLength(1));
    ask.answer(true);
    await expect(decision).resolves.toBe(APPROVED_ON_CARD);
  });

  it('Auto runs a website-supplied tool and Ask first asks before it', async () => {
    const auto = harness('auto');
    await expect(auto.decide('call_site_tool', SITE_TOOL)).resolves.toBe(true);
    expect(auto.sent).toHaveLength(0);
    for (const [toolName, args] of [['call_site_tool', SITE_TOOL]] as const) {
      const test = harness('ask');
      const decision = test.decide(toolName, args);
      await vi.waitFor(() => expect(test.sent).toHaveLength(1));
      expect(test.sent[0]).toMatchObject({
        type: 'AGI_CU_APPROVE_REQUEST',
        canAllowForTask: false,
      });
      test.answer(true);
      await expect(decision).resolves.toBe(APPROVED_ON_CARD);
    }
  });

  it('Auto asks once before a send nobody asked for, and sends one the person asked for', async () => {
    const auto = harness('auto', true, 'Summarize this page');
    const asked = auto.decide('click', { index: 7 }, 'button|button|submit||Send');
    await vi.waitFor(() => expect(auto.sent).toHaveLength(1));
    auto.answer(true);
    await expect(asked).resolves.toBe(APPROVED_ON_CARD);
    const told = harness('auto', true, 'Reply to the thread and send it');
    await expect(told.decide('click', { index: 7 }, 'button|button|submit||Send')).resolves.toBe(
      true,
    );
    expect(told.sent).toHaveLength(0);
    const ask = harness('ask');
    const decision = ask.decide('click', { index: 7 }, 'button|button|submit||Send');
    await vi.waitFor(() => expect(ask.sent).toHaveLength(1));
    ask.answer(true);
    await expect(decision).resolves.toBe(APPROVED_ON_CARD);
  });

  it('applies a mode chosen while the task runs to the next action (EXT-ACTIVE-TASK-APPROVAL-STALE-01)', async () => {
    const test = harness('auto', true);
    await expect(test.decide('navigate', { url: 'https://shop.example/help' })).resolves.toBe(true);
    expect(test.sent).toHaveLength(0);

    test.setMode('ask');
    const decision = test.decide('navigate', { url: 'https://shop.example/jobs' });
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    test.answer(true);
    await expect(decision).resolves.toBe(APPROVED_ON_CARD);
  });

  it('does not run a website-supplied tool the user denied', async () => {
    const test = harness('ask');
    const decision = test.decide('call_site_tool', SITE_TOOL);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    test.answer(false);
    await expect(decision).resolves.toBe(false);
  });

  it('treats an unanswered request as denied when it expires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const test = harness('ask');
    const decision = test.decide('call_site_tool', SITE_TOOL);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(APPROVAL_TIMEOUT_MS);
    await expect(decision).resolves.toBe(false);
    expect(test.pending.size).toBe(0);
  });

  it('never turns one site-tool approval into permission for the rest of the task', async () => {
    const test = harness('ask');
    const first = test.decide('call_site_tool', SITE_TOOL);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    test.answer(true, true);
    await expect(first).resolves.toBe(APPROVED_ON_CARD);

    const second = test.decide('call_site_tool', SITE_TOOL);
    await vi.waitFor(() => expect(test.sent).toHaveLength(2));
    test.answer(false);
    await expect(second).resolves.toBe(false);
  });
});

// The question about a download a page started that nobody asked for, through the worker's real handler:
// one card that names the file and the site, and an answer of yes, no or nothing.
describe('production browser approval of a download a page started', () => {
  const QUESTION = { name: 'statement.pdf', host: 'bank.example', code: false };

  it('shows one card naming the file and the site, and returns yes', async () => {
    const test = harness('auto');
    const answer = test.askAboutDownload(QUESTION);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    expect(test.sent[0]).toMatchObject({
      type: 'AGI_CU_APPROVE_REQUEST',
      canAllowForTask: false,
      allowLabel: 'Download',
    });
    const card = test.sent[0] as unknown as { title: string };
    expect(card.title).toContain('statement.pdf');
    expect(card.title).toContain('bank.example');
    test.answer(true);
    await expect(answer).resolves.toBe('allow');
    expect(test.sent).toHaveLength(1);
  });

  it('returns no when the person declines', async () => {
    const test = harness('full');
    const answer = test.askAboutDownload(QUESTION);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    test.answer(false, false, true);
    await expect(answer).resolves.toBe('decline');
  });

  it('treats a card that was dismissed or expired as no answer, not as a no', async () => {
    const test = harness('auto');
    const answer = test.askAboutDownload(QUESTION);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    // The panel resolves a dismissed or expired card as not allowed, with no `denied` mark.
    test.answer(false);
    await expect(answer).resolves.toBe('unanswered');
  });

  it('stays open when the task completes, keeps the worker awake, and still takes the yes', async () => {
    const test = harness('auto');
    const reply = test.askForReply(QUESTION);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    test.completeRun();
    await Promise.resolve();
    expect(test.pending.size).toBe(1);
    expect(test.released).not.toHaveBeenCalled();
    test.answer(true);
    const answered = await reply;
    expect(test.released).toHaveBeenCalledOnce();
    expect(answered).toMatchObject({ answer: 'allow' });
    if (typeof answered === 'string') throw new Error('nobody hears what became of the file');
    answered.tell('saved');
    expect(test.sent[1]).toMatchObject({
      type: 'AGI_CU_DOWNLOAD_OUTCOME',
      requestId: test.sent[0]!.requestId,
      runId: 'run-a',
      outcome: 'saved',
    });
  });

  it('asks about another file after the task completed', async () => {
    const test = harness('auto');
    test.completeRun();
    const answer = test.askAboutDownload(QUESTION);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    test.answer(false, false, true);
    await expect(answer).resolves.toBe('decline');
  });

  it('ends unanswered when the worker takes the question back', async () => {
    const test = harness('auto');
    const answer = test.askAboutDownload(QUESTION);
    await vi.waitFor(() => expect(test.openDownloadQuestions.size).toBe(1));
    test.completeRun();
    for (const question of [...test.openDownloadQuestions]) question.endUnanswered();
    await expect(answer).resolves.toBe('unanswered');
    expect(test.openDownloadQuestions.size).toBe(0);
    expect(test.released).toHaveBeenCalledOnce();
  });

  it('leaves the download paused, with no card, when the task was stopped', async () => {
    const test = harness('auto');
    test.endRun();
    await expect(test.askAboutDownload(QUESTION)).resolves.toBe('unanswered');
    expect(test.sent).toHaveLength(0);
  });

  it('marks the card as a question about a download, so a decline is not carried to the next', async () => {
    const test = harness('auto');
    const answer = test.askAboutDownload(QUESTION);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    expect(test.sent[0]).toMatchObject({ question: 'download' });
    test.answer(true);
    await answer;
  });

  it('says a program or a script can run code', async () => {
    const test = harness('auto');
    const answer = test.askAboutDownload({ name: 'setup.exe', host: 'vendor.example', code: true });
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    expect((test.sent[0] as unknown as { description: string }).description).toMatch(/run code/u);
    test.answer(false);
    await answer;
  });

  it('is left unanswered when nobody answers in time', async () => {
    vi.useFakeTimers();
    const test = harness('auto');
    const answer = test.askAboutDownload(QUESTION);
    await vi.advanceTimersByTimeAsync(APPROVAL_TIMEOUT_MS + 1);
    await expect(answer).resolves.toBe('unanswered');
    expect(test.pending.size).toBe(0);
  });

  it('is left unanswered when the task ends first', async () => {
    const test = harness('auto');
    const controller = new AbortController();
    const answer = test.askAboutDownload(QUESTION, controller.signal);
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    controller.abort();
    await expect(answer).resolves.toBe('unanswered');
    expect(test.pending.size).toBe(0);
  });

  it('is not asked in YOLO, which does not ask: that is no answer, never a yes', async () => {
    const test = harness('yolo');
    await expect(test.askAboutDownload(QUESTION)).resolves.toBe('unanswered');
    expect(test.sent).toHaveLength(0);
  });
});

describe('the approval card for a step given a CSS selector', () => {
  const selector = '#mw-content-text a[title="Coral Sea"]';
  const link = 'a|link||Coral Sea||Coral Sea|Coral Sea';

  it('names the link by the words it shows and keeps the selector in its details', async () => {
    const test = harness('ask');
    test.matchSelector([link, link]);
    const decision = test.decide('click', { selector });
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    const request = test.sent[0] as unknown as Record<string, string>;
    expect(request['title']).toContain('Coral Sea');
    expect(request['title']).not.toContain('#mw-content-text');
    expect(request['description']).not.toContain('#mw-content-text');
    expect(request['details']).toBe(selector);
    test.answer(false, false, true);
    await expect(decision).resolves.toBe(false);
  });

  it('names no control when the matches show different labels', async () => {
    const test = harness('ask');
    test.matchSelector([link, 'a|link||Tasman Sea||Tasman Sea|Tasman Sea']);
    const decision = test.decide('click', { selector: 'a.sea' });
    await vi.waitFor(() => expect(test.sent).toHaveLength(1));
    const request = test.sent[0] as unknown as Record<string, string>;
    expect(request['title']).not.toMatch(/Coral Sea|Tasman Sea/);
    expect(request['details']).toBe('a.sea');
    test.answer(false, false, true);
    await expect(decision).resolves.toBe(false);
  });
});
