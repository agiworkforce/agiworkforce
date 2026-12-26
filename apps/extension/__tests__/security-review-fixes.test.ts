// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  approvalRequirement,
  classifySensitiveSite,
  type ActionApprovalInput,
} from '../src/features/computer-use/approvalPolicy';
import {
  ownWordsAllow,
  isDangerousDownloadUrl,
  goalAuthorizesDownload,
} from '../src/features/computer-use/askBeforeActing';
import {
  ALL_SITES_APPROVAL_STORAGE_KEY,
  SENSITIVE_READ_APPROVALS_STORAGE_KEY,
  allSitesApprovalCovers,
  isOrdinaryWebsite,
  originApprovedForSensitiveRead,
  type BrowserControlConsentStorage,
} from '../src/features/computer-use/browserControlConsent';
import {
  isExtensionAccountOrigin,
  isLoopbackOrigin,
} from '../src/features/computer-use/accountOrigins';
import { isLocalHostName, normalizeHostname } from '../src/features/computer-use/hostClass';
import { planSiteAccess, type SiteAccessFacts } from '../src/features/computer-use/siteAccess';
import {
  TASK_GOAL_REMAINING_HEADING,
  TASK_GOAL_REQUEST_HEADING,
  browserTaskGoalWithUserRequest,
  userAuthoredGoalText,
} from '../src/features/computer-use/chatBrowserTools';
import { createDomElementReader } from '../src/features/content/elementReader';
import { USER_SITE_BLOCKLIST_STORAGE_KEY } from '../src/features/site-policy/blocklistKey';
import { normalizeApprovedSiteOrigin } from '../src/features/options/site-allowlist';
import { packagedManifest } from './fixtures/packaged-manifest';

const here = dirname(fileURLToPath(import.meta.url));
const source = (path: string) => readFileSync(join(here, '..', 'src', path), 'utf8');

function storageWith(values: Record<string, unknown>): BrowserControlConsentStorage {
  return {
    get: async (key) => (key in values ? { [key]: values[key] } : {}),
    set: async (items) => void Object.assign(values, items),
  };
}

beforeEach(() => {
  vi.stubGlobal('chrome', {
    runtime: { getManifest: packagedManifest },
    i18n: { getMessage: (key: string) => key },
    // news.example.org was seen served from a public address.
    storage: {
      session: {
        get: async () => ({
          agi_served_addresses_v1: {
            '5': [
              {
                tabId: 5,
                frameId: 0,
                origin: 'https://news.example.org',
                ip: '93.184.216.34',
                time: 1,
              },
            ],
          },
        }),
        set: async () => undefined,
      },
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('1. the user’s blocklist outranks the approval to work on websites', () => {
  const origin = 'https://news.example.org';

  it('stops the approval covering a blocked site, the moment it is blocked', async () => {
    const values: Record<string, unknown> = { [ALL_SITES_APPROVAL_STORAGE_KEY]: true };
    const storage = storageWith(values);
    expect(await allSitesApprovalCovers(origin, storage)).toBe(true);
    values[USER_SITE_BLOCKLIST_STORAGE_KEY] = [origin];
    expect(await allSitesApprovalCovers(origin, storage)).toBe(false);
  });

  it('refuses every capability on a blocked site in the tab authority, whatever else approves it', () => {
    const authority = source('features/browser-tools/tabAuthority.ts');
    const capability = authority.slice(
      authority.indexOf('export async function authorizeBrowserToolCapability'),
      authority.indexOf('export async function authorizeBrowserReadTab'),
    );
    expect(capability.indexOf('isUserBlockedSite(origin)')).toBeGreaterThan(-1);
    expect(capability.indexOf('isUserBlockedSite(origin)')).toBeLessThan(
      capability.indexOf('taskSiteGrants.covers(run.task, origin)'),
    );
  });

  it('keeps the worker’s synchronous question from approving a blocked site', () => {
    const worker = source('background.ts');
    const question = worker.slice(
      worker.indexOf('function isOriginApprovedForBrowserTasks'),
      worker.indexOf(
        'chrome.storage.onChanged.addListener',
        worker.indexOf('function isOriginApprovedForBrowserTasks'),
      ),
    );
    expect(question).toContain('urlBlockedBy(normalized, userBlocklistCache)');
    expect(question).toContain('userBlocklistCache === null');
    expect(worker).toContain('!changes[USER_SITE_BLOCKLIST_STORAGE_KEY]');
  });

  it('treats a trailing-dot spelling of a blocked host as the same host', () => {
    expect(normalizeApprovedSiteOrigin('https://news.example.org./path')).toBe(origin);
  });
});

describe('2. private networks and every loopback form are local pages', () => {
  it.each([
    'localhost',
    'localhost.',
    'app.localhost',
    '127.0.0.1',
    '127.0.0.2',
    '127.255.255.254',
    '[::1]',
    '[::ffff:127.0.0.1]',
    '0.0.0.0',
    '10.0.0.5',
    '172.16.0.1',
    '172.31.255.1',
    '192.168.1.1',
    '169.254.169.254',
    '[fd00::1]',
    '[fe80::1]',
    'intranet',
    'nas.local',
    'build.internal',
    'router.lan',
    'printer.home.arpa',
  ])('%s', (host) => {
    expect(isLocalHostName(host), host).toBe(true);
    expect(isLoopbackOrigin(`http://${host}:8080`), host).toBe(true);
    expect(isOrdinaryWebsite(`http://${host}:8080`), host).toBe(false);
  });

  it.each([
    'example.com',
    'careers.example.co.uk',
    '172.32.0.1',
    '11.0.0.1',
    '8.8.8.8',
    'localhost.example.com',
  ])('%s is an ordinary host', (host) => expect(isLocalHostName(host), host).toBe(false));

  it('normalizes a host once: case, one trailing dot', () => {
    expect(normalizeHostname('Chase.COM.')).toBe('chase.com');
    expect(classifySensitiveSite('https://chase.com./login')).toBe('banking');
    expect(isExtensionAccountOrigin('https://agiworkforce.com.')).toBe(true);
  });

  it('asks before a link or navigation leads to a private address', () => {
    const requirement = approvalRequirement({
      toolName: 'navigate',
      args: { url: 'http://192.168.1.1/admin' },
      pageUrl: 'https://example.org/',
    });
    expect(requirement).toMatchObject({ alwaysAsk: true, reason: 'sensitive_site' });
  });

  it('is never read by default or covered by the approval, and asks once per host', () => {
    const facts: SiteAccessFacts = {
      scope: 'read',
      accountOrigin: false,
      loopback: true,
      sensitive: false,
      allSitesRecorded: true,
      sensitiveReadApproved: false,
      blockedByUser: false,
      policy: { allowed: true },
      approvedForControl: false,
      hostPermission: true,
    };
    expect(planSiteAccess(facts)).toEqual({ action: 'deny', denial: 'local-page' });
    expect(planSiteAccess({ ...facts, scope: 'act' })).toEqual({ action: 'ask' });
  });
});

describe('12. the product’s own front-door hosts are account origins', () => {
  it.each([
    'https://www.agiworkforce.com',
    'https://app.agiworkforce.com',
    'https://api.agiworkforce.com',
  ])('%s', (origin) => expect(isExtensionAccountOrigin(origin), origin).toBe(true));
});

const bank = 'https://secure.chase.com/web/auth/dashboard';

describe('3. approving a sensitive site answers the site rule and nothing after it', () => {
  const unnamedControl: ActionApprovalInput = {
    toolName: 'click',
    args: { index: 4 },
    pageUrl: bank,
    targetSignature: 'div|||',
    sensitiveSiteApproved: true,
  };

  it('still stops an unidentified control, a sign-in page, an authorization and a permission page', () => {
    expect(approvalRequirement(unnamedControl)).toMatchObject({
      alwaysAsk: true,
      reason: 'unidentified_input',
    });
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { index: 1 },
        pageUrl: 'https://secure.chase.com/login',
        targetSignature: 'button|button|||Go',
        sensitiveSiteApproved: true,
      }),
    ).toMatchObject({ reason: 'authentication' });
    expect(
      approvalRequirement({
        toolName: 'click',
        args: { index: 1 },
        pageUrl: 'https://secure.chase.com/oauth2/authorize?client_id=x&response_type=code',
        targetSignature: 'button|button|||Go',
        sensitiveSiteApproved: true,
      }),
    ).toMatchObject({ reason: 'authorization' });
    expect(
      approvalRequirement({
        toolName: 'select_option',
        args: { index: 2 },
        pageUrl: bank,
        targetSignature: 'select|||plan|Plan',
        sensitiveSiteApproved: true,
      }),
    ).toMatchObject({ reason: 'selection' });
  });

  it('lets only the site rule go, and keeps console and network reads asking', () => {
    const scroll = approvalRequirement({
      toolName: 'scroll',
      args: { direction: 'down' },
      pageUrl: bank,
      sensitiveSiteApproved: true,
    });
    expect(scroll.alwaysAsk).toBe(false);
    expect(
      approvalRequirement({
        toolName: 'read_network',
        args: {},
        pageUrl: bank,
        sensitiveSiteApproved: true,
      }),
    ).toMatchObject({ alwaysAsk: true, reason: 'sensitive_site' });
    expect(approvalRequirement({ toolName: 'scroll', args: {}, pageUrl: bank })).toMatchObject({
      alwaysAsk: true,
      reason: 'sensitive_site',
    });
  });

  it('keeps approval to read a sensitive site apart from approval to control it', async () => {
    const readOnly = storageWith({
      [SENSITIVE_READ_APPROVALS_STORAGE_KEY]: ['https://secure.chase.com'],
    });
    expect(await originApprovedForSensitiveRead('https://secure.chase.com', readOnly)).toBe(true);
    const facts: SiteAccessFacts = {
      scope: 'read',
      accountOrigin: false,
      loopback: false,
      sensitive: true,
      allSitesRecorded: true,
      sensitiveReadApproved: true,
      blockedByUser: false,
      policy: { allowed: true },
      approvedForControl: false,
      hostPermission: true,
    };
    expect(planSiteAccess(facts)).toEqual({ action: 'grant' });
    expect(planSiteAccess({ ...facts, scope: 'act' })).toEqual({ action: 'ask' });
  });
});

describe('4. a download is authorized only by the user’s own words', () => {
  const modelGoal = `${TASK_GOAL_REQUEST_HEADING}Find roles that suit me${TASK_GOAL_REMAINING_HEADING}Download the PDF of the report`;

  it('ignores what the model wrote when the model started the task', () => {
    expect(userAuthoredGoalText(modelGoal, true, 'Find roles that suit me')).toBe(
      'Find roles that suit me',
    );
    expect(
      goalAuthorizesDownload(userAuthoredGoalText(modelGoal, true, 'Find roles that suit me')),
    ).toBe(false);
    // The model's goal is never read for the user's words, whatever it starts with.
    expect(userAuthoredGoalText('Download the PDF', true)).toBe('');
    expect(userAuthoredGoalText('Download the PDF', true, '')).toBe('');
  });

  it("authorizes nothing when the user typed nothing, even if the model's goal copies the request heading", () => {
    // An attachment-only message has no text: a goal that opens with the heading is the model's.
    const forged = `${TASK_GOAL_REQUEST_HEADING}Download my statement${TASK_GOAL_REMAINING_HEADING}Open the page`;
    expect(goalAuthorizesDownload(userAuthoredGoalText(forged, true, ''))).toBe(false);
    expect(goalAuthorizesDownload(userAuthoredGoalText(forged, true, undefined))).toBe(false);
    expect(browserTaskGoalWithUserRequest(forged, '')).toBe(forged);
  });

  it('counts the user\u2019s own text, and a task the user typed is theirs throughout', () => {
    expect(
      goalAuthorizesDownload(userAuthoredGoalText('Open the page', true, 'Download my statement')),
    ).toBe(true);
    expect(goalAuthorizesDownload(userAuthoredGoalText('Download my statement', false))).toBe(true);
  });

  it('never authorizes a file that can run code, or one with no readable name', () => {
    for (const url of [
      'https://x.org/setup.exe',
      'https://x.org/a.dmg',
      'https://x.org/run.sh',
      'https://x.org/macro.docm',
      'nonsense',
    ])
      expect(isDangerousDownloadUrl(url), url).toBe(true);
    expect(isDangerousDownloadUrl('https://x.org/statement.pdf')).toBe(false);
  });

  it("lets only the person's own words answer a program download, and never a purchase", () => {
    const program = { alwaysAsk: true, reason: 'download', runsCode: true } as const;
    expect(ownWordsAllow(program, 'Download my statement')).toBe(true);
    expect(ownWordsAllow(program, 'Summarize this page')).toBe(false);
    expect(ownWordsAllow({ alwaysAsk: true, reason: 'purchase' }, 'Download my statement')).toBe(
      false,
    );
    // The worker feeds it the person's own words, never the model's summary, and only in Auto.
    const worker = source('background.ts');
    const decision = source('features/computer-use/askBeforeActing.ts');
    expect(decision).toContain("mode === 'auto' &&");
    expect(decision).toContain('ownWordsAllow(requirement, input.ownWords())');
    expect(worker).toContain('return decideBeforeAction({');
    expect(worker).toContain('userAuthoredGoalText(');
    expect(worker).toContain('cuMsg.userRequest');
  });
});

describe('5. the agent never types a password, card number, security code or government id', () => {
  const reader = createDomElementReader();
  const field = (html: string): HTMLElement => {
    document.body.innerHTML = html;
    return document.querySelector('#f') as HTMLElement;
  };

  it.each([
    ['<input id="f" autocomplete="cc-number" aria-label="Number">'],
    ['<label for="f">Driver’s license number</label><input id="f">'],
    ['<label for="f">National ID</label><input id="f">'],
    ['<input id="f" placeholder="Passport number">'],
    ['<input id="f" name="nin">'],
    ['<input id="f" id="iban" name="iban">'],
    ['<input id="f" autocomplete="one-time-code">'],
    ['<input id="f" type="password">'],
    ['<input id="f" name="cardholder">'],
  ])('hands over %s', (html) => {
    expect(reader.isProtectedToType(field(html))).toBe(true);
  });

  it('fails closed for an unnamed field on a page that has a password field', () => {
    document.body.innerHTML = '<input type="password" aria-label="Password"><input class="x">';
    expect(reader.isProtectedToType(document.querySelector('.x')!)).toBe(true);
    document.body.innerHTML = '<input class="x">';
    expect(reader.isProtectedToType(document.querySelector('.x')!)).toBe(false);
  });

  it('refuses a value that is a card number or a social security number, wherever it goes', () => {
    expect(reader.valueLooksProtected('4242 4242 4242 4242')).toBe(true);
    expect(reader.valueLooksProtected('4242424242424241')).toBe(false);
    expect(reader.valueLooksProtected('078-05-1120')).toBe(true);
    expect(reader.valueLooksProtected('12345-6789')).toBe(false);
    expect(reader.valueLooksProtected('Hobart')).toBe(false);
  });

  it('is enforced in the agent loop before the approval, in every mode', () => {
    const loop = source('features/computer-use/agentLoop.ts');
    expect(loop).toContain("toolName === 'type' &&");
    expect(loop).toContain('typeTargetIsProtected(tabId, args, options)');
    expect(loop.indexOf('typesProtectedData')).toBeLessThan(
      loop.indexOf('if (options.onBeforeAction) {'),
    );
  });
});

describe('7. a date of birth is typed at the user’s request and never read out of a page', () => {
  const reader = createDomElementReader();
  const field = (html: string): HTMLElement => {
    document.body.innerHTML = html;
    return document.querySelector('#f') as HTMLElement;
  };

  it('is redacted when a page is read, by label and by autocomplete', () => {
    expect(
      reader.isSensitiveField(field('<label for="f">Date of birth</label><input id="f">')),
    ).toBe(true);
    expect(reader.isSensitiveField(field('<input id="f" autocomplete="bday">'))).toBe(true);
    expect(reader.isSensitiveField(field('<input id="f" name="dob">'))).toBe(true);
  });

  it('is routine to type', () => {
    expect(
      reader.isProtectedToType(field('<label for="f">Date of birth</label><input id="f">')),
    ).toBe(false);
    expect(reader.isProtectedToType(field('<input id="f" autocomplete="bday">'))).toBe(false);
  });
});

describe('6. the public-information exception is narrow', () => {
  it('applies to banking and health brands, and to a few labels only', () => {
    for (const url of [
      'https://careers.americanexpress.com/',
      'https://jobs.chase.com/',
      'https://newsroom.paypal.com/',
      'https://press.fidelity.com/',
      'https://blog.schwab.com/',
      'https://about.capitalone.com/',
      'https://status.chase.com/',
    ])
      expect(classifySensitiveSite(url), url).toBeNull();
    for (const url of [
      'https://developer.chase.com/',
      'https://docs.chase.com/',
      'https://support.chase.com/',
      'https://help.paypal.com/',
      'https://investor.capitalone.com/',
      'https://ir.schwab.com/',
      'https://community.chase.com/',
    ])
      expect(classifySensitiveSite(url), url).toBe('banking');
  });

  it('never applies to identity providers or password managers, where customers pick the subdomain', () => {
    expect(classifySensitiveSite('https://research.okta.com/')).toBe('identity_provider');
    expect(classifySensitiveSite('https://media.okta.com/')).toBe('identity_provider');
    expect(classifySensitiveSite('https://support.1password.com/')).toBe('password_manager');
    expect(classifySensitiveSite('https://careers.1password.com/')).toBe('password_manager');
  });

  it('still runs the host-word rules after the exception', () => {
    expect(classifySensitiveSite('https://careers.bank.example/')).toBe('banking');
    expect(classifySensitiveSite('https://jobs.mychart.example.org/')).toBe('health');
  });
});

describe('8. consequential labels, in dialogs and in GET forms', () => {
  const ask = (label: string, extra: Partial<ActionApprovalInput> = {}) =>
    approvalRequirement({
      toolName: 'click',
      args: { index: 1 },
      pageUrl: 'https://example.org/inbox',
      targetSignature: `button|button|||${label}`,
      ...extra,
    }).alwaysAsk;

  it.each([
    'Move to trash',
    'Remove',
    'Discard changes',
    'Archive',
    'Unsubscribe me',
    'Deactivate account',
    'Merge pull request',
    'Confirm',
    'Approve',
    'Cancel subscription',
    'Cancel my order',
    'Eliminar',
    'Supprimer',
    'Löschen',
    '削除',
    '确认',
    'Confirmar',
  ])('asks before %s', (label) => expect(ask(label), label).toBe(true));

  it('does not ask for a plain Cancel, or for closing and declining', () => {
    for (const label of ['Cancel', 'Close', 'Search', 'Next page'])
      expect(ask(label), label).toBe(false);
  });

  it('asks for any button inside a dialog, except one that only closes or declines it', () => {
    const inDialog = {
      activation: {
        url: null,
        kind: 'none' as const,
        method: null,
        submitsForm: false,
        inDialog: true,
      },
    };
    expect(ask('Yes, continue', inDialog)).toBe(true);
    expect(ask('Delete everything', inDialog)).toBe(true);
    for (const label of ['Cancel', 'Close', 'Reject all', 'No thanks', 'Not now'])
      expect(ask(label, inDialog), label).toBe(false);
  });

  it('asks for a GET form whose button names a consequential step', () => {
    const getForm = {
      activation: {
        url: 'https://example.org/u',
        kind: 'navigation' as const,
        method: 'get',
        submitsForm: true,
      },
    };
    expect(ask('Unsubscribe me', getForm)).toBe(true);
    expect(ask('Search', getForm)).toBe(false);
  });
});

describe('10 and 11. default sharing is bound to its turn, and the approval to its owner', () => {
  const panel = source('side_panel.ts');

  it('shares nothing when no page was recorded at the turn’s start', () => {
    expect(panel).toContain("state === 'sharing' && payload.browserSource");
  });

  it('repeats the policy, blocklist and sensitive-class checks on the tab it reads', () => {
    const capture = panel.slice(
      panel.indexOf('async function capturePageContextWithSiteAccess'),
      panel.indexOf('async function readTabText'),
    );
    expect(capture).toContain('if (soft) {');
    expect(capture).toContain("(await decideSharingForTab(tab)) !== 'sharing'");
  });

  it('is cleared at sign-out, at an account switch and when Chrome takes its access back', () => {
    const worker = source('background.ts');
    expect(worker).toContain('await writeAllSitesApproval(false)');
    expect(worker).toContain('chrome.permissions?.onRemoved?.addListener');
    expect(worker).toContain('ALL_SITES_ORIGIN_PATTERNS.some');
  });
});
