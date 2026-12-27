/**
 * Every read of a page for the model goes through one gate, inside capturePageContext, so attach
 * page, an @-mention, the tab picker, right-click summarize and a snapshot refresh cannot skip the
 * user's agreement, the sensitive-site card, or the account, blocked and policy refusals.
 *
 * @vitest-environment node
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { isLoopbackOrigin } from '../src/features/computer-use/accountOrigins';
import { isRestrictedPageUrl } from '../src/features/side-panel/surface-policy';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/side_panel.ts'),
  'utf8',
);
const program = ts.createSourceFile('side_panel.ts', source, ts.ScriptTarget.Latest, true);
const functions = program.statements.filter(
  (node): node is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(node) &&
    ['siteReadPolicyRefusal', 'pageReadRefusal', 'capturePageContext'].includes(
      node.name?.text ?? '',
    ),
);
if (functions.length !== 3) throw new Error('The page read gate was not found');

interface Options {
  url?: string;
  allSitesApproved?: boolean;
  sensitiveApproved?: boolean;
  blocked?: boolean;
  policyAllows?: boolean;
  policyReason?: string;
  account?: boolean;
  /** Where the worker says the page was loaded from. */
  address?: 'local' | 'public' | 'unverifiable';
  ownApproval?: boolean;
  /** Whether the site is approved for control, which is what admits a local name. */
  approvedForControl?: boolean;
  awaitApproval?: boolean;
  /** What the person answers when a page is attached before sending: null once allowed. */
  answerBeforeSending?: string | null;
}

function harness(options: Options = {}) {
  const url = options.url ?? 'https://shop.example.com/page';
  const tab = { id: 7, windowId: 1, url, status: 'complete', title: 'Page' };
  const read = vi.fn(async () => ({
    ok: true as const,
    text: 'PAGE TEXT',
    truncated: false,
    documentId: 'doc-1',
    source: { tabId: 7, windowId: 1, url, title: 'Page' },
  }));
  const awaitSitesApproval = vi.fn(async () => options.awaitApproval ?? false);
  const requestBrowserSiteAccess = vi.fn(async () => ({ status: 'granted' as const }));
  const askToReadBeforeSending = vi.fn(async () => options.answerBeforeSending ?? null);
  const dependencies = {
    chrome: {
      tabs: { get: async () => tab, query: async () => [tab] },
    },
    activePageQuery: async () => ({ active: true }),
    MAX_PAGE_TEXT_CHARACTERS: 30_000,
    PAGE_CONTEXT_BLOCKED_REASON: 'blocked',
    PAGE_CONTEXT_CHANGED_REASON: 'changed',
    PAGE_CONTEXT_LOADING_REASON: 'loading',
    PAGE_CONTEXT_DENIED_REASON: 'denied',
    ACCOUNT_ORIGIN_REFUSAL: 'account',
    t: (key: string) => key,
    describePageContextFailure: (message: string) => message,
    isRestrictedPageUrl,
    normalizeApprovedSiteOrigin: (origin: string) => origin,
    isExtensionAccountOrigin: () => options.account === true,
    isUserBlockedSite: async () => options.blocked === true,
    loadSitePolicyInput: async () => ({ admin: null, userAllowlist: [] as string[] }),
    evaluateSitePolicy: () =>
      options.policyAllows === false
        ? { allowed: false, reason: options.policyReason ?? 'admin-blocked' }
        : { allowed: true },
    sitePolicyDenialMessage: () => 'policy',
    taskSiteAddress: vi.fn(async () => options.address ?? 'public'),
    originApprovedOnItsOwn: async () => options.ownApproval === true,
    isLoopbackOrigin,
    originApprovedForBrowserControl: async () => options.approvedForControl !== false,
    sitesApprovalRecorded: async () => options.allSitesApproved === true,
    awaitSitesApproval,
    classifySensitiveSite: (candidate: string) => (candidate.includes('bank') ? 'banking' : null),
    originApprovedForSensitiveRead: async () => options.sensitiveApproved === true,
    requestBrowserSiteAccess,
    askToReadBeforeSending,
    readCardScope: async () => 'read',
    ensureStreamingAssistant: () => undefined,
    renderMessages: () => undefined,
    readTabText: read,
  };
  const body = functions.map((node) => node.getText(program)).join('\n');
  const compiled = ts.transpileModule(`${body}\nreturn capturePageContext;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  });
  vi.stubGlobal('chrome', dependencies.chrome);
  // llm-guardrail-allow: executes repository-owned panel code inside this isolated test fixture.
  const run = new Function(...Object.keys(dependencies), compiled.outputText)(
    ...Object.values(dependencies),
  ) as (
    selected?: unknown,
    max?: number,
    gate?: { streamId?: string; askBeforeSending?: true },
  ) => Promise<{ ok: boolean; reason?: string }>;
  return { run, read, awaitSitesApproval, requestBrowserSiteAccess, askToReadBeforeSending };
}

describe('the panel reads a page only through the gate', () => {
  it('waits for the one agreement before reading, and reads once it is given', async () => {
    const waiting = harness({ allSitesApproved: false, awaitApproval: false });
    const refused = await waiting.run(undefined, 30_000, { streamId: 's1' });
    expect(refused.ok).toBe(false);
    expect(waiting.awaitSitesApproval).toHaveBeenCalledOnce();
    expect(waiting.read).not.toHaveBeenCalled();

    const agreed = harness({ allSitesApproved: false, awaitApproval: true });
    expect((await agreed.run(undefined, 30_000, { streamId: 's1' })).ok).toBe(true);
    expect(agreed.read).toHaveBeenCalledOnce();
  });

  it('a call with no turn (attach, @-mention, picker, summarize, refresh) is gated the same way', async () => {
    const h = harness({ allSitesApproved: false, awaitApproval: false });
    const result = await h.run({ tabId: 7, windowId: 1, url: 'https://shop.example.com/page' });
    expect(result.ok).toBe(false);
    expect(h.awaitSitesApproval).toHaveBeenCalledWith(null, 'https://shop.example.com');
    expect(h.read).not.toHaveBeenCalled();
  });

  it.each([
    ['an account page', { account: true }, 'account'],
    ['a site the user blocked', { blocked: true }, 'spSiteBlockedByYou'],
    // A read refusal names reading, not browser automation.
    ['a site the policy denies', { policyAllows: false }, 'spSiteReadBlockedByOrganization'],
    [
      'a site outside the allowlist',
      { policyAllows: false, policyReason: 'outside-admin-allowlist' },
      'spSiteReadBlockedByOrganization',
    ],
    // A policy that could not be read is not a statement about the site: it keeps its own sentence.
    [
      'a page while the policy cannot be read',
      { policyAllows: false, policyReason: 'admin-unavailable' },
      'policy',
    ],
  ])(
    'refuses %s before any approval is asked or any script runs',
    async (_name, options, reason) => {
      const h = harness({ allSitesApproved: true, ...options });
      const result = await h.run();
      expect(result.ok).toBe(false);
      expect(result.reason).toBe(reason);
      expect(h.read).not.toHaveBeenCalled();
      expect(h.awaitSitesApproval).not.toHaveBeenCalled();
    },
  );

  it('keeps a public name served from a private address behind its own card', async () => {
    const noTurn = harness({ allSitesApproved: true, address: 'local' });
    const refused = await noTurn.run();
    // No turn, no card: the refusal names where to approve the site instead of promising to ask.
    expect(refused).toMatchObject({ ok: false, reason: 'spSiteAccessLocalPageNext' });
    expect(noTurn.read).not.toHaveBeenCalled();

    const inTurn = harness({ allSitesApproved: true, address: 'local' });
    expect((await inTurn.run(undefined, 30_000, { streamId: 's1' })).ok).toBe(true);
    expect(inTurn.requestBrowserSiteAccess).toHaveBeenCalledOnce();

    const approved = harness({ allSitesApproved: true, address: 'local', ownApproval: true });
    expect((await approved.run()).ok).toBe(true);
    expect(approved.requestBrowserSiteAccess).not.toHaveBeenCalled();
  });

  it('asks about a page whose address could not be learned, as about a private one', async () => {
    const noTurn = harness({ allSitesApproved: true, address: 'unverifiable' });
    expect(await noTurn.run()).toMatchObject({ ok: false, reason: 'spSiteAccessLocalPageNext' });
    expect(noTurn.read).not.toHaveBeenCalled();

    const inTurn = harness({ allSitesApproved: true, address: 'unverifiable' });
    expect((await inTurn.run(undefined, 30_000, { streamId: 's1' })).ok).toBe(true);
    expect(inTurn.requestBrowserSiteAccess).toHaveBeenCalledOnce();
  });

  it('reads a page known to be served from a public address under the one approval', async () => {
    const h = harness({ allSitesApproved: true, address: 'public' });
    expect((await h.run()).ok).toBe(true);
    expect(h.requestBrowserSiteAccess).not.toHaveBeenCalled();
  });

  it('keeps a sensitive site behind its own card: refused with no turn, asked inside one', async () => {
    const noTurn = harness({ url: 'https://bank.example.com/', allSitesApproved: true });
    const refused = await noTurn.run();
    expect(refused.ok).toBe(false);
    expect(noTurn.read).not.toHaveBeenCalled();
    expect(noTurn.requestBrowserSiteAccess).not.toHaveBeenCalled();

    const inTurn = harness({ url: 'https://bank.example.com/', allSitesApproved: true });
    expect((await inTurn.run(undefined, 30_000, { streamId: 's1' })).ok).toBe(true);
    expect(inTurn.requestBrowserSiteAccess).toHaveBeenCalledOnce();
  });

  it.each([
    ['a private page', { address: 'local' as const }],
    ['a page whose address could not be learned', { address: 'unverifiable' as const }],
    ['a sensitive site', { url: 'https://bank.example.com/' }],
  ])(
    'asks above the composer about %s the person attaches, and reads only when allowed',
    async (_name, options) => {
      const allowed = harness({ allSitesApproved: true, ...options });
      expect((await allowed.run(undefined, 30_000, { askBeforeSending: true })).ok).toBe(true);
      expect(allowed.askToReadBeforeSending).toHaveBeenCalledOnce();
      expect(allowed.requestBrowserSiteAccess).not.toHaveBeenCalled();

      const declined = harness({
        allSitesApproved: true,
        answerBeforeSending: 'declined',
        ...options,
      });
      expect(await declined.run(undefined, 30_000, { askBeforeSending: true })).toMatchObject({
        ok: false,
        reason: 'declined',
      });
      expect(declined.read).not.toHaveBeenCalled();

      // A read nobody asked for never raises a question.
      const automatic = harness({ allSitesApproved: true, ...options });
      expect((await automatic.run()).ok).toBe(false);
      expect(automatic.askToReadBeforeSending).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['an account page', { account: true }],
    ['a site the user blocked', { blocked: true }],
    ['a site the policy denies', { policyAllows: false }],
  ])('never asks about %s, even when the person attaches it', async (_name, options) => {
    const h = harness({ allSitesApproved: true, address: 'local', ...options });
    expect((await h.run(undefined, 30_000, { askBeforeSending: true })).ok).toBe(false);
    expect(h.askToReadBeforeSending).not.toHaveBeenCalled();
    expect(h.read).not.toHaveBeenCalled();
  });

  it.each(['http://intranet/', 'http://localhost:3000/', 'http://192.168.1.1/'])(
    'sends the person to settings for %s instead of asking, whatever address it reports',
    async (url) => {
      const h = harness({ url, allSitesApproved: true, approvedForControl: false });
      expect(await h.run(undefined, 30_000, { askBeforeSending: true })).toMatchObject({
        ok: false,
        reason: 'spSiteAccessLocalPageNext',
      });
      expect(h.askToReadBeforeSending).not.toHaveBeenCalled();
      expect(h.read).not.toHaveBeenCalled();
    },
  );

  it('asks the sensitive site once, with the same scope the turn will act under (one card)', () => {
    // The read card and the control card are one request: it is made with the turn's scope, so an
    // answer to it covers the debugger use that follows and no second card is raised.
    expect(source).toContain('await readCardScope(gate.streamId)');
  });

  it('is the only place a page text is read for the model', () => {
    const callers = [...source.matchAll(/\breadTabText\(/gu)].length;
    // One definition and one call, inside capturePageContext.
    expect(callers).toBe(2);
  });

  describe('pixels of a page go through the same gate as its text', () => {
    const worker = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/background.ts'),
      'utf8',
    );
    const driver = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../src/features/computer-use/cdpDriver.ts'),
      'utf8',
    );
    const sources = (): Array<[string, string]> => {
      const root = join(dirname(fileURLToPath(import.meta.url)), '../src');
      const found: Array<[string, string]> = [];
      const walk = (directory: string): void => {
        for (const entry of readdirSync(directory)) {
          const path = join(directory, entry);
          if (statSync(path).isDirectory()) walk(path);
          else if (/\.ts$/u.test(entry)) found.push([path, readFileSync(path, 'utf8')]);
        }
      };
      walk(root);
      return found;
    };

    it('captures the visible tab in the worker only, and each capture is preceded by an authorization', () => {
      const calls = sources().flatMap(([path, text]) =>
        [...text.matchAll(/\.captureVisibleTab\(/gu)].map(() => path),
      );
      expect(calls.every((path) => path.endsWith('/src/background.ts'))).toBe(true);
      expect(calls).toHaveLength(2);
      // The screenshot message: the read gate, the same one a page read goes through.
      const handler = worker.slice(worker.indexOf("case 'CAPTURE_SCREENSHOT': {"));
      const handlerEnd = handler.indexOf("case 'GET_ACCESSIBILITY_TREE'");
      const body = handler.slice(0, handlerEnd);
      expect(body.indexOf('authorizeBrowserReadTab(')).toBeGreaterThan(-1);
      expect(body.indexOf('authorizeBrowserReadTab(')).toBeLessThan(
        body.indexOf('captureVisibleTab('),
      );
      // The capture-page shortcut: the stricter acting gate.
      const shortcut = worker.slice(worker.lastIndexOf('authorizeBrowserToolTab(tab.id,'));
      expect(shortcut.indexOf('authorizeBrowserToolTab(')).toBe(0);
      expect(shortcut.indexOf('authorizeBrowserToolTab(')).toBeLessThan(
        shortcut.indexOf('captureVisibleTab('),
      );
    });

    it('takes a debugger screenshot only inside the driver, which the run guard wraps', () => {
      const uses = sources().flatMap(([path, text]) =>
        [...text.matchAll(/Page\.captureScreenshot/gu)].map(() => path),
      );
      expect(uses.every((path) => path.endsWith('/src/features/computer-use/cdpDriver.ts'))).toBe(
        true,
      );
      expect(uses).toHaveLength(1);
      // Through sendCommand, so the run's ownership guard (site, account, blocklist, policy) runs.
      const screenshot = driver.slice(driver.indexOf('export async function screenshot('));
      expect(screenshot.slice(0, 2400)).toContain("'Page.captureScreenshot'");
      expect(screenshot.slice(0, 2400)).not.toContain('sendDebuggerCommand');
    });

    it('asks the worker for pixels only after the panel has read the tab through the gate', () => {
      const senders = sources().flatMap(([path, text]) =>
        [...text.matchAll(/type: 'CAPTURE_SCREENSHOT'/gu)].map(() => path),
      );
      // The panel and the in-page panel; the worker decides for both.
      expect(senders.map((path) => path.slice(path.lastIndexOf('/src/')))).toEqual(
        expect.arrayContaining(['/src/side_panel.ts', '/src/content.ts']),
      );
      const send = source.indexOf("type: 'CAPTURE_SCREENSHOT'");
      const gate = source.lastIndexOf('pageReadRefusal(tab)', send);
      expect(gate).toBeGreaterThan(-1);
      expect(send - gate).toBeLessThan(800);
    });
  });
});
