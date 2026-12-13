/**
 * The second security review and the live round that followed it: what a connection's address says
 * about a public name, what a tab is at the click and not when it was listed, what "Submit order"
 * means off a checkout page, where Auto starts its effort, and where the cookies API may reach.
 *
 * @vitest-environment jsdom
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getEffortLadder, getModelEffortOptions, listChatModels } from '@agiworkforce/types';
import {
  approvalRequirement,
  isAuthenticationPage,
} from '../src/features/computer-use/approvalPolicy';
import { isLocalHostName, isLocalIpAddress } from '../src/features/computer-use/hostClass';
import {
  forgetRemoteAddress,
  noteMainFrame,
  recordNetworkEvent,
  servedAddressFor,
} from '../src/features/computer-use/remoteAddress';
import { judgeOtherTab, type OtherTabChecks } from '../src/features/side-panel/otherTabs';
import { getManagedEffortControlState } from '../src/features/cloud-bridge/managedModelPicker';
import { routingTaskTypeForPageTurn } from '../src/features/cloud-bridge/pageActionIntent';
import { packagedManifest } from './fixtures/packaged-manifest';

vi.stubGlobal('chrome', { runtime: { getManifest: packagedManifest } });

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '../src');

describe('a public name that is really a private address', () => {
  it.each([
    '10.0.0.5',
    '127.0.0.1',
    '169.254.1.1',
    '192.168.1.1',
    '172.16.4.2',
    '::1',
    'fe80::1',
    'fd00::1',
    '::ffff:192.168.1.1',
    '[64:ff9b::c0a8:101]',
    '64:ff9b::192.168.1.1',
  ])('counts %s as local', (address) => {
    expect(isLocalIpAddress(address)).toBe(true);
  });

  it.each(['8.8.8.8', '93.184.216.34', '2606:4700:4700::1111', '64:ff9b::808:808', ''])(
    'does not count %s as local',
    (address) => {
      expect(isLocalIpAddress(address)).toBe(false);
    },
  );

  it('sees a NAT64 literal in a host name as local too, when no address was read', () => {
    expect(isLocalHostName('[64:ff9b::c0a8:101]')).toBe(true);
  });

  it('reads the address of the main document from the network events, for that address only', () => {
    forgetRemoteAddress(9);
    // The name looks public; the connection went to a private address.
    noteMainFrame(9, 'main');
    recordNetworkEvent(9, 'Network.responseReceived', {
      type: 'Document',
      frameId: 'main',
      response: { url: 'https://192.168.1.1.nip.io/admin#top', remoteIPAddress: '192.168.1.1' },
    });
    expect(servedAddressFor(9, 'https://192.168.1.1.nip.io/admin')).toBe('local');
    // Another address, another tab: not seen. Another kind of response: nothing is inferred.
    expect(servedAddressFor(9, 'https://localtest.me/')).toBe('unseen');
    expect(servedAddressFor(10, 'https://192.168.1.1.nip.io/admin')).toBe('unobservable');
    recordNetworkEvent(9, 'Network.responseReceived', {
      type: 'Image',
      frameId: 'main',
      response: { url: 'https://cdn.example.com/a.png', remoteIPAddress: '10.0.0.1' },
    });
    expect(servedAddressFor(9, 'https://cdn.example.com/a.png')).toBe('unseen');
    // A public address is public.
    recordNetworkEvent(9, 'Network.responseReceived', {
      type: 'Document',
      frameId: 'main',
      response: { url: 'https://example.org/', remoteIPAddress: '93.184.216.34' },
    });
    expect(servedAddressFor(9, 'https://example.org/')).toBe('public');
    // An address that was not reported is not seen, and the name rules stand.
    recordNetworkEvent(9, 'Network.responseReceived', {
      type: 'Document',
      frameId: 'main',
      response: { url: 'https://example.net/', remoteIPAddress: '' },
    });
    expect(servedAddressFor(9, 'https://example.net/')).toBe('unseen');
    forgetRemoteAddress(9);
    expect(servedAddressFor(9, 'https://192.168.1.1.nip.io/admin')).toBe('unobservable');
  });

  it('is not overwritten by a frame inside the page: only the main frame speaks for it', () => {
    forgetRemoteAddress(11);
    noteMainFrame(11, 'main');
    recordNetworkEvent(11, 'Network.responseReceived', {
      type: 'Document',
      frameId: 'main',
      response: { url: 'https://shop.example/', remoteIPAddress: '192.168.0.9' },
    });
    // The page embeds a frame whose document came from a public address, with the same address.
    recordNetworkEvent(11, 'Network.responseReceived', {
      type: 'Document',
      frameId: 'child',
      response: { url: 'https://shop.example/', remoteIPAddress: '93.184.216.34' },
    });
    expect(servedAddressFor(11, 'https://shop.example/')).toBe('local');
    forgetRemoteAddress(11);
  });
});

describe('the tab the user picked, judged as it is at the click', () => {
  const checks: OtherTabChecks = {
    isAccountOrigin: (origin) => origin === 'https://app.agi.example',
    isBlocked: async (url) => new URL(url).origin === 'https://blocked.example',
    policyAllows: async (url) => new URL(url).origin !== 'https://denied.example',
  };

  it('finds a tab that moved to a bank sensitive, so it keeps its card', async () => {
    await expect(
      judgeOtherTab({ url: 'https://ordinary.example/page' }, checks),
    ).resolves.toMatchObject({
      allowed: true,
      keepsCard: null,
    });
    await expect(
      judgeOtherTab({ url: 'https://www.chase.com/accounts' }, checks),
    ).resolves.toMatchObject({ allowed: true, keepsCard: 'sensitive' });
    await expect(
      judgeOtherTab({ url: 'http://localhost:8765/jobs.html' }, checks),
    ).resolves.toMatchObject({ allowed: true, keepsCard: 'local' });
  });

  it.each([
    ['an account page', 'https://app.agi.example/chat'],
    ['a site the user blocked since', 'https://blocked.example/x'],
    ['a site policy denies since', 'https://denied.example/x'],
    ['an address that is not a web page', 'chrome://settings'],
  ])('refuses %s', async (_label, url) => {
    await expect(judgeOtherTab({ url }, checks)).resolves.toEqual({ allowed: false });
  });

  it('refuses a private window', async () => {
    await expect(
      judgeOtherTab({ url: 'https://ordinary.example/', incognito: true }, checks),
    ).resolves.toEqual({ allowed: false });
  });

  it('is applied again at the click, and the click refuses a tab that is elsewhere now', () => {
    const source = readFileSync(join(SRC, 'side_panel.ts'), 'utf8');
    const attach = source.slice(
      source.indexOf('async function attachOtherTab('),
      source.indexOf('async function attachOtherTab(') + 3500,
    );
    expect(attach).toContain('await judgeOtherTab(live!, await buildOtherTabChecks())');
    expect(attach).toContain('judged.url !== candidate.url');
    expect(attach).toContain('judged.keepsCard !== null');
  });
});

describe('"Submit order" on a page that takes no payment', () => {
  const submit = (pageUrl: string, label = 'Submit order') =>
    approvalRequirement({
      toolName: 'click',
      args: { index: 3 },
      pageUrl,
      targetSignature: `button||submit||${label}`,
      activation: {
        url: pageUrl,
        kind: 'submit',
        method: 'post',
        submitsForm: true,
        inDialog: false,
      } as never,
    });

  it('is a form submit that asks once, not a purchase handed to the user', () => {
    const requirement = submit('https://qa-fixtures.example.com/form-simple.html');
    expect(requirement.alwaysAsk).toBe(true);
    expect(requirement.reason).not.toBe('purchase');
  });

  it('is still a purchase on a checkout page', () => {
    expect(submit('https://shop.example.com/checkout').reason).toBe('purchase');
  });

  it.each(['Place your order', 'Pay now', 'Confirm and pay', 'Submit payment'])(
    'is still a purchase anywhere when the label says "%s"',
    (label) => {
      expect(submit('https://qa-fixtures.example.com/form-simple.html', label).reason).toBe(
        'purchase',
      );
    },
  );

  it('knows a sign-in page from its address', () => {
    expect(isAuthenticationPage('https://portal.example.com/signin.html')).toBe(true);
    expect(isAuthenticationPage('https://portal.example.com/jobs.html')).toBe(false);
  });
});

describe('where Auto starts its effort', () => {
  it('shows Medium, not the first stop of the list, when the routed model offers it', () => {
    const model = listChatModels().find((candidate) =>
      getModelEffortOptions(candidate.id).includes('medium'),
    )!;
    const state = getManagedEffortControlState('auto', model.id, undefined, 'max_15x');
    expect(state.status).toBe('ready');
    if (state.status === 'ready' && getEffortLadder(model.id, 'max_15x').levels.includes('medium'))
      expect(state.effort).toBe('medium');
  });

  it('keeps an effort the user picked', () => {
    const model = listChatModels().find((candidate) =>
      getModelEffortOptions(candidate.id).includes('low'),
    )!;
    const state = getManagedEffortControlState('auto', model.id, 'low', 'max_15x');
    if (state.status === 'ready') expect(state.effort).toBe('low');
  });

  it('is a default the routed turn sends, set where the handler resolves effort', () => {
    const handler = readFileSync(join(SRC, 'features/cloud-bridge/managedChatHandler.ts'), 'utf8');
    expect(handler).toContain("getModelEffortOptions(modelKey).includes('medium') ? 'medium'");
    expect(handler).toContain('isAutoSelection(selection) && request.quickMode !== true');
  });
});

describe('a turn with two pages', () => {
  it('is a comparison, not the lightest model at minimal effort', () => {
    expect(
      routingTaskTypeForPageTurn('simple_chat', {
        tools: [],
        text: 'Compare the plans on this page with my other tab',
        pageCount: 2,
      }),
    ).toBe('reasoning');
    expect(
      routingTaskTypeForPageTurn('simple_chat', { tools: [], text: 'What is on this page?' }),
    ).toBe('simple_chat');
  });
});

describe('the cookies API stays on our own hosts', () => {
  function sources(directory: string): string[] {
    return readdirSync(directory).flatMap((entry) => {
      const path = join(directory, entry);
      if (statSync(path).isDirectory()) return sources(path);
      return /\.(ts|tsx)$/u.test(entry) ? [path] : [];
    });
  }

  /** Every way source can reach the cookies API: chrome.cookies, chrome['cookies'], { cookies } = chrome. */
  function cookieReaches(path: string): string[] {
    const file = ts.createSourceFile(
      path,
      readFileSync(path, 'utf8'),
      ts.ScriptTarget.ES2022,
      true,
    );
    const found: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isPropertyAccessExpression(node) && node.name.text === 'cookies')
        found.push(node.getText(file));
      if (
        ts.isElementAccessExpression(node) &&
        (ts.isStringLiteralLike(node.argumentExpression) ||
          ts.isNoSubstitutionTemplateLiteral(node.argumentExpression)) &&
        node.argumentExpression.text === 'cookies'
      )
        found.push(node.getText(file));
      if (
        ts.isBindingElement(node) &&
        ((node.propertyName && node.propertyName.getText(file) === 'cookies') ||
          (!node.propertyName && node.name.getText(file) === 'cookies'))
      )
        found.push(node.getText(file));
      ts.forEachChild(node, visit);
    };
    visit(file);
    return found;
  }

  /** Parsing every extension source file is slow on a loaded CI runner, so it runs once, with its own budget. */
  let callers: string[] = [];
  beforeAll(() => {
    callers = sources(SRC).filter((path) => cookieReaches(path).length > 0);
  }, 30_000);

  it('is reached from one module, by any spelling, and only for the sign-in sync host', () => {
    expect(callers.map((path) => path.slice(SRC.length + 1))).toEqual([
      'features/cloud-bridge/clerkAuth.ts',
    ]);
  });

  it('sees bracket access and destructuring, which a text search for "chrome.cookies" would miss', () => {
    const probe = (code: string): number => {
      const file = ts.createSourceFile('probe.ts', code, ts.ScriptTarget.ES2022, true);
      let count = 0;
      const visit = (node: ts.Node): void => {
        if (ts.isPropertyAccessExpression(node) && node.name.text === 'cookies') count += 1;
        if (
          ts.isElementAccessExpression(node) &&
          ts.isStringLiteralLike(node.argumentExpression) &&
          node.argumentExpression.text === 'cookies'
        )
          count += 1;
        if (ts.isBindingElement(node) && node.name.getText(file) === 'cookies') count += 1;
        ts.forEachChild(node, visit);
      };
      visit(file);
      return count;
    };
    expect(probe("chrome['cookies'].getAll({})")).toBe(1);
    expect(probe('const { cookies } = chrome;')).toBe(1);
    expect(probe('chrome.cookies.getAll({})')).toBe(1);
    expect(probe('const x = 1;')).toBe(0);
  });

  it("names only the sync host's origin, and drops any other cookie before acting", () => {
    const clerk = readFileSync(join(SRC, 'features/cloud-bridge/clerkAuth.ts'), 'utf8');
    const reads = [...clerk.matchAll(/\.getAll\(\{\s*url:\s*([^}\s]+)\s*\}\)/gu)].map((m) => m[1]);
    expect(reads.length).toBeGreaterThan(0);
    for (const read of reads) expect(['syncHost.origin', 'origin']).toContain(read);
    expect(clerk).not.toMatch(/chrome\.cookies\s*\.(?:set|remove|get|getAllCookieStores)\(/u);
    expect(clerk).toContain("cookie.name.startsWith('__client_uat')");
    expect(clerk).toMatch(
      /const listener = \(\{ cookie, removed, cause \}[^)]*\): void => \{\s*if \(!isSyncHostSessionCookie\(cookie, host\)\) return;/u,
    );
  });
});
