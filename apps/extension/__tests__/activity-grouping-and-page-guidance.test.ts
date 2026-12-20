import { describe, expect, it } from 'vitest';
import type { AgentActivityEntry } from '@agiworkforce/client-runtime';
import {
  finishedSummary,
  groupRepeatedSteps,
  searchQuery,
  stepDurationMs,
} from '../src/features/side-panel/activityGrouping';
import { joinSystemGuidance, sidePanelPageGuidance } from '../src/features/side-panel/pageGuidance';
import {
  decidePageSharing,
  readPageSharingEnabled,
  writePageSharingEnabled,
  type PageSharingFacts,
} from '../src/features/side-panel/pageSharing';
import { chatBrowserToolDefinitions } from '../src/features/computer-use/chatBrowserTools';

const search = (id: number, query?: string): AgentActivityEntry => ({
  kind: 'tool',
  id: `tool-${id}`,
  toolCallId: `call-${id}`,
  name: 'web_search',
  category: 'web-search',
  summary: 'Searching the web',
  status: 'completed',
  startedAtMs: 1_000 * id,
  completedAtMs: 1_000 * id + 1_000,
  ...(query ? { input: { query } } : {}),
});

const progress = (id: number, summary = 'Searching the web'): AgentActivityEntry => ({
  kind: 'progress',
  id: `progress-${id}`,
  progressId: `p-${id}`,
  summary,
  status: 'completed',
  startedAtMs: 1_000 * id,
});

describe('repeated activity rows', () => {
  it('shows twenty-two identical searches as one counted row that names the queries', () => {
    const entries = [
      ...Array.from({ length: 9 }, (_, index) => search(index, `bay area data jobs ${index}`)),
      ...Array.from({ length: 13 }, (_, index) => progress(100 + index)),
    ];
    const items = groupRepeatedSteps(entries);
    expect(items).toHaveLength(1);
    const group = items[0]!;
    expect(group.kind).toBe('group');
    if (group.kind !== 'group') return;
    expect(group.count).toBe(9);
    expect(group.search).toBe(true);
    expect(group.queries).toHaveLength(9);
    expect(group.queries[0]).toBe('bay area data jobs 0');
  });

  it('leaves a single step, a running step and differently named steps alone', () => {
    const running = { ...search(1), status: 'running' as const };
    expect(groupRepeatedSteps([search(1)])).toEqual([{ kind: 'entry', entry: search(1) }]);
    expect(groupRepeatedSteps([search(1), running]).every((item) => item.kind === 'entry')).toBe(
      true,
    );
    expect(
      groupRepeatedSteps([search(1), progress(2, 'Reading the page')]).every(
        (item) => item.kind === 'entry',
      ),
    ).toBe(true);
  });

  it('puts the past tense on a finished title', () => {
    expect(finishedSummary('Searching the web')).toBe('Searched the web');
    expect(finishedSummary('Opening example.com')).toBe('Opened example.com');
    expect(finishedSummary('Created notes.md')).toBe('Created notes.md');
  });

  it('reads and bounds the query, and times a finished step from its own timestamps', () => {
    expect(searchQuery(search(1, '  jobs\n near   me '))).toBe('jobs near me');
    expect(searchQuery(search(1, 'x'.repeat(500)))?.length).toBe(120);
    expect(searchQuery(progress(1))).toBeUndefined();
    expect(stepDurationMs(progress(2))).toBeUndefined();
    expect(stepDurationMs({ ...progress(2), completedAtMs: 4_500 })).toBe(2_500);
    expect(stepDurationMs({ ...search(1), elapsedMs: 700 })).toBe(700);
  });
});

describe('what the model is told about the panel', () => {
  it('tells it to answer from an attached page and never to say it cannot see the screen', () => {
    const text = sidePanelPageGuidance({ pageAttached: true, readTool: false })!;
    expect(text).toMatch(/attached/);
    expect(text).toMatch(/Search the web only if the user asks/);
    expect(text).toMatch(/never say you cannot see/);
    expect(text).toMatch(/refused or declined, say why/);
    expect(text).not.toContain('browser_read_page');
  });

  it('names the read tool, and makes it the first move, only when the turn has it', () => {
    const text = sidePanelPageGuidance({ pageAttached: false, readTool: true })!;
    expect(text).toContain('call browser_read_page first');
    expect(sidePanelPageGuidance({ pageAttached: false, readTool: false })).toBeNull();
  });

  it('says acting needs site approval, never that it cannot use the browser, when tools are withheld for it', () => {
    const text = sidePanelPageGuidance({
      pageAttached: false,
      readTool: false,
      pageAccessNeeded: true,
    })!;
    expect(text).toMatch(/needs their approval for the site/);
    expect(text).toMatch(/Never say you cannot use or see/);
    // With a tool on the turn the ordinary guidance applies.
    expect(
      sidePanelPageGuidance({ pageAttached: false, readTool: true, pageAccessNeeded: true }),
    ).toContain('call browser_read_page first');
  });

  it('tells it to do a requested page action in the tab, not answer it from text or a search', () => {
    const asked = sidePanelPageGuidance({
      pageAttached: true,
      readTool: true,
      actTool: true,
      actionRequested: true,
    })!;
    expect(asked).toContain('Do it there with browser_task');
    expect(asked).toMatch(/reading the text or searching the web does not do it/);
    const offered = sidePanelPageGuidance({ pageAttached: false, readTool: true, actTool: true })!;
    expect(offered).toContain('do it in the tab with browser_task');
    expect(sidePanelPageGuidance({ pageAttached: true, readTool: true })).not.toContain(
      'browser_task',
    );
  });

  it('carries no address or title, which belong to the page and are data', () => {
    for (const input of [
      { pageAttached: true, readTool: true },
      { pageAttached: false, readTool: true },
    ])
      expect(sidePanelPageGuidance(input)).not.toMatch(/https?:|\.com/);
  });

  it('joins the panel text before a platform prompt and drops what is empty', () => {
    expect(joinSystemGuidance('a', undefined, 'b')).toBe('a\n\nb');
    expect(joinSystemGuidance(null, undefined)).toBeUndefined();
  });

  it('offers the read tool only where the plan and site allow it', () => {
    expect(chatBrowserToolDefinitions('read').map((tool) => tool.function.name)).toEqual([
      'browser_read_page',
    ]);
    expect(chatBrowserToolDefinitions(undefined)).toEqual([]);
  });
});

const sharing: PageSharingFacts = {
  enabled: true,
  signedIn: true,
  removedForThisPage: false,
  sharedOnce: false,
  explicitContext: false,
  readablePage: true,
  site: {
    accountOrigin: false,
    blockedByUser: false,
    policy: { allowed: true },
    hostPermission: true,
    loopback: false,
    approvedForControl: false,
    sensitive: false,
    allSitesRecorded: true,
  },
};

describe('sharing the open page by default', () => {
  it('shares on a site Chrome lets AGI read', () => {
    expect(decidePageSharing(sharing)).toBe('sharing');
  });

  it('offers one tap where Chrome access is missing, and never shares by itself', () => {
    expect(
      decidePageSharing({ ...sharing, site: { ...sharing.site, hostPermission: false } }),
    ).toBe('needs-access');
  });

  it('stops when the user turned it off or removed this page', () => {
    expect(decidePageSharing({ ...sharing, enabled: false })).toBe('off');
    expect(decidePageSharing({ ...sharing, removedForThisPage: true })).toBe('off');
  });

  it('shares nothing from the account site, a blocked site, a denied site or a browser page', () => {
    expect(decidePageSharing({ ...sharing, site: { ...sharing.site, accountOrigin: true } })).toBe(
      'none',
    );
    expect(decidePageSharing({ ...sharing, site: { ...sharing.site, blockedByUser: true } })).toBe(
      'none',
    );
    expect(
      decidePageSharing({
        ...sharing,
        site: { ...sharing.site, policy: { allowed: false, message: 'org' } },
      }),
    ).toBe('none');
    expect(decidePageSharing({ ...sharing, readablePage: false })).toBe('none');
    expect(decidePageSharing({ ...sharing, signedIn: false })).toBe('none');
  });

  it('shares a local page only once the user has approved it', () => {
    const local = { ...sharing.site, loopback: true };
    expect(decidePageSharing({ ...sharing, site: local })).toBe('none');
    expect(decidePageSharing({ ...sharing, site: { ...local, approvedForControl: true } })).toBe(
      'sharing',
    );
  });

  it('leaves the subject to a page, selection or tabs the user attached', () => {
    expect(decidePageSharing({ ...sharing, explicitContext: true })).toBe('none');
  });

  it('is on until the user switches it off, and survives an unreadable setting', async () => {
    const values: Record<string, unknown> = {};
    const storage = {
      get: async (key: string) => ({ [key]: values[key] }),
      set: async (items: Record<string, unknown>) => void Object.assign(values, items),
    };
    expect(await readPageSharingEnabled(storage)).toBe(true);
    await writePageSharingEnabled(false, storage);
    expect(await readPageSharingEnabled(storage)).toBe(false);
    expect(
      await readPageSharingEnabled({
        get: async () => {
          throw new Error('storage unavailable');
        },
        set: async () => undefined,
      }),
    ).toBe(true);
  });
});

describe('a site the product treats as sensitive', () => {
  it('keeps the page off by default, with one tap to share it once or always', () => {
    const bank = { ...sharing, site: { ...sharing.site, sensitive: true } };
    expect(decidePageSharing(bank)).toBe('sensitive');
    expect(decidePageSharing({ ...bank, sharedOnce: true })).toBe('sharing');
    expect(decidePageSharing({ ...bank, enabled: false })).toBe('sensitive');
    expect(decidePageSharing({ ...bank, site: { ...bank.site, approvedForControl: true } })).toBe(
      'sharing',
    );
  });
});

describe('the sensitive-site classifier', () => {
  it('treats a brand\u2019s public-information subdomains as ordinary sites', async () => {
    const { classifySensitiveSite } = await import('../src/features/computer-use/approvalPolicy');
    for (const url of [
      'https://careers.americanexpress.com/en/sites/CX_1',
      'https://jobs.chase.com/search',
      'https://newsroom.paypal.com/',
      'https://press.fidelity.com/',
      'https://about.schwab.com/',
    ])
      expect(classifySensitiveSite(url), url).toBeNull();
  });

  it('keeps the brands\u2019 own sites, their other subdomains and look-alike hosts sensitive', async () => {
    const { classifySensitiveSite } = await import('../src/features/computer-use/approvalPolicy');
    expect(classifySensitiveSite('https://www.americanexpress.com/')).toBe('banking');
    expect(classifySensitiveSite('https://americanexpress.com/login')).toBe('banking');
    expect(classifySensitiveSite('https://global.americanexpress.com/dashboard')).toBe('banking');
    expect(classifySensitiveSite('https://secure.chase.com/')).toBe('banking');
    expect(classifySensitiveSite('https://mychart.example.org/')).toBe('health');
    expect(classifySensitiveSite('https://accounts.google.com/')).toBe('identity_provider');
    // Only the leftmost label counts: this is not the careers site of anything.
    expect(classifySensitiveSite('https://login.careers.americanexpress.com/')).toBe('banking');
    expect(classifySensitiveSite('https://careers.americanexpress.com.evil.example/')).toBeNull();
  });
});
