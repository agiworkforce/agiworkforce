import { describe, expect, it, vi } from 'vitest';
import {
  approvalRequirement,
  classifySensitiveSite,
  type ActionApprovalInput,
} from '../src/features/computer-use/approvalPolicy';
import {
  actionNeedsApproval,
  downloadAskedFor,
  goalAuthorizesDownload,
  type BrowserPermissionMode,
} from '../src/features/computer-use/askBeforeActing';
import { asksInAutoMode } from '../src/features/computer-use/crucialActions';
import { readsWithoutActing } from '../src/features/computer-use/approvalPolicy';
import {
  ALL_SITES_APPROVAL_STORAGE_KEY,
  allSitesApprovalCovers,
  hasBrowserControlConsent,
  isOrdinaryWebsite,
  originApprovedForBrowserControl,
  type BrowserControlConsentStorage,
  type BrowserControlPermissions,
} from '../src/features/computer-use/browserControlConsent';
import { packagedManifest } from './fixtures/packaged-manifest';

vi.stubGlobal('chrome', { runtime: { getManifest: packagedManifest } });

const SITE = 'https://careers.example.com/en/sites/CX_1';

/** Whether the application asks the user, as the worker's before-action hook decides it. */
async function asks(
  mode: BrowserPermissionMode,
  input: ActionApprovalInput,
  options: { approved?: boolean; sensitivePage?: boolean } = {},
): Promise<boolean> {
  const requirement = approvalRequirement({
    ...input,
    sensitiveSiteApproved: options.sensitivePage === true && options.approved !== false,
  });
  return actionNeedsApproval({
    alwaysAsk: requirement.alwaysAsk,
    reason: requirement.reason,
    crucial: asksInAutoMode(requirement),
    mode,
    allowedForTask: false,
    readsOnly: readsWithoutActing(input.toolName),
    siteApproved: async () => options.approved !== false,
  });
}

const routineTask: ActionApprovalInput[] = [
  { toolName: 'navigate', args: { url: 'https://example.org/jobs' }, pageUrl: SITE },
  { toolName: 'scroll', args: { direction: 'down' }, pageUrl: SITE },
  {
    toolName: 'click',
    args: { index: 3 },
    pageUrl: SITE,
    targetSignature: 'a|link|||Software engineer',
  },
  {
    toolName: 'type',
    args: { index: 1, text: 'LLM platform' },
    pageUrl: SITE,
    targetSignature: 'input||search|q|Search jobs',
  },
  { toolName: 'open_tab', args: { url: 'https://example.org/job/42' }, pageUrl: SITE },
];

const submitControl = {
  toolName: 'click',
  args: { index: 9 },
  pageUrl: 'https://example.org/apply',
  targetSignature: 'button|button|submit||Apply',
  activation: {
    url: 'https://example.org/apply',
    kind: 'none' as const,
    method: 'POST',
    submitsForm: true,
  },
};

describe('a routine five-step task on an ordinary site after the one approval', () => {
  it.each(['auto', 'full', 'yolo'] as const)(
    'asks the user nothing in %s: read, scroll, click, type and open a tab',
    async (mode) => {
      let prompts = 0;
      for (const step of routineTask) if (await asks(mode, step)) prompts += 1;
      expect(prompts).toBe(0);
    },
  );

  it('still asks at every step in Ask first, which is what that mode promises', async () => {
    let prompts = 0;
    for (const step of routineTask) if (await asks('ask', step)) prompts += 1;
    expect(prompts).toBeGreaterThan(0);
  });
});

describe('what stops a task before a consequential step', () => {
  // Owner direction 2026-12-12: Auto finishes the task, as Claude's Auto does; Ask first confirms.
  it('submits a form in Auto and asks in Ask first, however the button is named', async () => {
    for (const label of ['Apply', 'Next', 'Continue', 'Submit application']) {
      const input = { ...submitControl, targetSignature: `button|button|submit||${label}` };
      expect(await asks('auto', input), label).toBe(false);
      expect(await asks('ask', input), label).toBe(true);
    }
  });

  it('leaves a search or filter form alone, which only reads', async () => {
    const search = {
      ...submitControl,
      targetSignature: 'button|button|submit||Search',
      activation: { ...submitControl.activation, method: 'GET' },
    };
    expect(await asks('auto', search)).toBe(false);
  });

  it('refuses it in YOLO, which does not ask, so the step is left for the user', async () => {
    // The worker's hook answers "needs approval" with "do not run it" in YOLO.
    expect(await asks('yolo', submitControl)).toBe(true);
  });

  it('sends and accepts terms in Auto, and still stops before deleting, signing in or buying', async () => {
    for (const label of ['Send', 'I agree to the terms'])
      expect(
        await asks('auto', {
          toolName: 'click',
          args: { index: 1 },
          pageUrl: SITE,
          targetSignature: `button|button|||${label}`,
        }),
        label,
      ).toBe(false);
    for (const label of ['Delete account', 'Sign in', 'Place order'])
      expect(
        await asks('auto', {
          toolName: 'click',
          args: { index: 1 },
          pageUrl: SITE,
          targetSignature: `button|button|||${label}`,
        }),
        label,
      ).toBe(true);
  });
});

describe('a download the user’s own message asks for', () => {
  it('is authorized by the request, and a bare mention or an unasked fetch is not', () => {
    for (const goal of [
      'Download the PDF of my statement',
      'save the report as a file',
      'please export this to a document',
    ])
      expect(goalAuthorizesDownload(goal), goal).toBe(true);
    for (const goal of [
      'Find roles that suit me',
      'Open the downloads page',
      'Summarize this page',
    ])
      expect(goalAuthorizesDownload(goal), goal).toBe(false);
  });

  it('asks for a program and lets a document through in Auto', async () => {
    expect(
      await asks('auto', {
        toolName: 'download_file',
        args: { url: 'https://example.org/setup.exe' },
        pageUrl: SITE,
      }),
    ).toBe(true);
    // A document the task fetches proceeds in Auto (D-2026-12-12-02); a program asks.
    expect(
      await asks('auto', {
        toolName: 'download_file',
        args: { url: 'https://example.org/a.pdf' },
        pageUrl: SITE,
      }),
    ).toBe(false);
  });

  it('proceeds for a document the request asked for, and asks anyway for a file that can run code', () => {
    const asked = (url: string, goal: string, mode: 'auto' | 'ask' | 'yolo' = 'auto') =>
      downloadAskedFor({
        reason: 'download',
        toolName: 'download_file',
        mode,
        url,
        goal,
      });
    const goal = 'Download the PDF of my statement';
    expect(asked('https://example.org/statement.pdf', goal)).toBe(true);
    // Never for code, whatever the request says, and never for the name a query or a fragment gives.
    expect(asked('https://example.org/setup.exe', goal)).toBe(false);
    expect(asked('https://example.org/get?file=setup.exe', goal)).toBe(false);
    expect(asked('https://example.org/get#filename=tool.msi', goal)).toBe(false);
    // Not when the request did not ask, not in Ask first and not in YOLO (which does not ask).
    expect(asked('https://example.org/statement.pdf', 'Summarize this page')).toBe(false);
    expect(asked('https://example.org/statement.pdf', goal, 'ask')).toBe(false);
    expect(asked('https://example.org/statement.pdf', goal, 'yolo')).toBe(false);
  });
});

describe('a sensitive-class site, approved once', () => {
  const bank = 'https://secure.chase.com/web/auth/dashboard';

  it('asks per step until it is approved, then runs routine steps and keeps the rest', async () => {
    const scroll = { toolName: 'scroll', args: { direction: 'down' }, pageUrl: bank } as const;
    expect(await asks('auto', scroll, { approved: false, sensitivePage: true })).toBe(true);
    expect(await asks('auto', scroll, { approved: true, sensitivePage: true })).toBe(false);
    expect(
      await asks(
        'auto',
        { ...submitControl, pageUrl: bank },
        { approved: true, sensitivePage: true },
      ),
    ).toBe(true);
    // Reading a site's console or network shows secrets and goes on asking.
    expect(
      await asks('auto', { toolName: 'read_network', args: {}, pageUrl: bank }, { approved: true }),
    ).toBe(true);
  });

  it('never lets approval of the page you are on carry to a site you are heading to', async () => {
    expect(
      await asks(
        'auto',
        { toolName: 'open_tab', args: { url: 'https://www.mychart.com/' }, pageUrl: SITE },
        { approved: true, sensitivePage: false },
      ),
    ).toBe(true);
  });
});

function storageWith(values: Record<string, unknown>): BrowserControlConsentStorage {
  return {
    get: async (key) => (key in values ? { [key]: values[key] } : {}),
    set: async (items) => void Object.assign(values, items),
  };
}

function chromeAccess(granted: boolean): BrowserControlPermissions {
  return { contains: async () => granted, request: async () => granted, remove: async () => true };
}

describe('the one approval to work on websites', () => {
  const recorded = () => storageWith({ [ALL_SITES_APPROVAL_STORAGE_KEY]: true });

  it('covers ordinary sites only', () => {
    expect(isOrdinaryWebsite('https://careers.americanexpress.com')).toBe(true);
    expect(isOrdinaryWebsite('https://en.wikipedia.org')).toBe(true);
    for (const origin of [
      'https://www.americanexpress.com',
      'https://secure.chase.com',
      'https://accounts.google.com',
      'http://localhost:3000',
      'https://agiworkforce.com',
      'chrome://settings',
    ])
      expect(isOrdinaryWebsite(origin), origin).toBe(false);
  });

  it('counts as approval and control consent for an ordinary site, with Chrome access', async () => {
    const origin = 'https://en.wikipedia.org';
    expect(await allSitesApprovalCovers(origin, recorded())).toBe(true);
    expect(await hasBrowserControlConsent(origin, recorded(), chromeAccess(true))).toBe(true);
    expect(
      await originApprovedForBrowserControl(
        origin,
        async () => [],
        (value) => hasBrowserControlConsent(value, recorded(), chromeAccess(true)),
        (value) => allSitesApprovalCovers(value, recorded()),
      ),
    ).toBe(true);
  });

  it('gives nothing without the record, and nothing once Chrome has taken its access back', async () => {
    const origin = 'https://en.wikipedia.org';
    expect(await hasBrowserControlConsent(origin, storageWith({}), chromeAccess(true))).toBe(false);
    expect(await hasBrowserControlConsent(origin, recorded(), chromeAccess(false))).toBe(false);
  });

  it('never covers the account site, a local page or a sensitive-class site', async () => {
    for (const origin of [
      'https://agiworkforce.com',
      'http://localhost:3000',
      'https://secure.chase.com',
    ])
      expect(await hasBrowserControlConsent(origin, recorded(), chromeAccess(true)), origin).toBe(
        false,
      );
  });

  it('classifies the owner’s careers site as ordinary and the brand’s own site as banking', () => {
    expect(
      classifySensitiveSite(SITE.replace('careers.example.com', 'careers.americanexpress.com')),
    ).toBeNull();
    expect(classifySensitiveSite('https://www.americanexpress.com/')).toBe('banking');
  });
});

describe('what the agent types for the user, and what it hands back', () => {
  const field = (label: string) =>
    ({
      toolName: 'type',
      args: { index: 2, text: 'x' },
      pageUrl: 'https://example.org/signup',
      targetSignature: `input||text|f|${label}`,
    }) as const;

  it('types a date of birth the user gave, like any other field', () => {
    expect(approvalRequirement(field('Date of birth')).alwaysAsk).toBe(false);
    expect(approvalRequirement(field('DOB')).alwaysAsk).toBe(false);
  });

  it('still hands over passwords, card numbers, security codes and government ids', () => {
    for (const label of [
      'Password',
      'Card number',
      'CVV',
      'Security code',
      'Social security number',
      'Passport number',
    ])
      expect(approvalRequirement(field(label)), label).toMatchObject({
        alwaysAsk: true,
        reason: 'sensitive_input',
      });
  });
});
