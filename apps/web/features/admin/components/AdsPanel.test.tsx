import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
type UiModule = typeof import('@agiworkforce/ui');

type ConfirmRequest = {
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => unknown;
};

const confirmStub = vi.hoisted(() => ({
  confirm: vi.fn((request: ConfirmRequest) => {
    void request.onConfirm();
  }),
  dialog: null as React.ReactNode,
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<UiModule>()),
  useConfirmAction: () => confirmStub,
}));

const http = vi.hoisted(() => ({ requestJson: vi.fn() }));
vi.mock('@/shared/utils/request-json', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...http,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  addCsrfHeaders: vi.fn(async (headers: unknown) => headers),
}));

import AdsPanel from './AdsPanel';

const PHRASE = 'turn off ads';
const ID = '55555555-5555-4555-8555-555555555555';

const SWITCH = (key: string, over: Record<string, unknown> = {}) => ({
  key,
  present: true,
  killSwitch: false,
  defaultVariant: 'off',
  ruleCount: 0,
  rules: [],
  updatedAt: '2026-12-08T09:00:00.000Z',
  ...over,
});

const PILOT_RULE = {
  id: 'pilot',
  serves: 'on',
  plans: ['free'],
  surfaces: ['web'],
  countries: ['US', 'CA'],
  regions: [],
  roles: [],
  internalStaffOnly: false,
  namedAccounts: 3,
  rollout: { kind: 'percentage', percentage: 5 },
};

const CAPS = [
  { key: 'maxAdsPerDay', envKey: 'ADS_MAX_PER_DAY', value: 3, default: 3, source: 'default' },
  {
    key: 'maxAdsPerConversation',
    envKey: 'ADS_MAX_PER_CONVERSATION',
    value: 1,
    default: 2,
    source: 'environment',
  },
  {
    key: 'minAnswersBetweenAds',
    envKey: 'ADS_MIN_ANSWERS_BETWEEN',
    value: 5,
    default: 5,
    source: 'environment_rejected',
  },
  {
    key: 'decisionFreshnessMs',
    envKey: 'ADS_DECISION_FRESHNESS_MS',
    value: 120000,
    default: 120000,
    source: 'default',
  },
  {
    key: 'decisionDeadlineMs',
    envKey: 'ADS_DECISION_DEADLINE_MS',
    value: 3000,
    default: 3000,
    source: 'default',
  },
  {
    key: 'classifierInputChars',
    envKey: 'ADS_CLASSIFIER_INPUT_CHARS',
    value: 3000,
    default: 3000,
    source: 'default',
  },
];

const ARM_DAY = {
  exposedTurns: 100,
  classifierCalls: 30,
  adsShown: 10,
  fillRate: 0.1,
  impressions: 9,
  clicks: 2,
  hides: 1,
  reports: 0,
  timeouts: 1,
  errors: 2,
  latencyP50Ms: 400,
  latencyP95Ms: 900,
};
const EMPTY_DAY = Object.fromEntries(Object.keys(ARM_DAY).map((key) => [key, null]));
const ARM_TOTAL = {
  exposedTurns: 100,
  classifierCalls: 30,
  adsShown: 10,
  fillRate: 0.1,
  classifierCallsPerAd: 3,
  impressions: 9,
  clicks: 2,
  hides: 1,
  reports: 0,
  timeouts: 1,
  errors: 2,
  cohorts: [] as unknown[],
};

function overview(over: Record<string, unknown> = {}) {
  return {
    switches: [
      SWITCH('ads.serving', { ruleCount: 1, rules: [PILOT_RULE] }),
      SWITCH('ads.surface'),
      SWITCH('ads.region'),
      SWITCH('ads.provider.house'),
    ],
    holdout: { registered: true, runningNow: true },
    overrideServed: { accounts: 0, workspaces: 0 },
    masterKey: 'ads.serving',
    killSwitchLastChange: null,
    killSwitchPhrase: PHRASE,
    allowlist: { surfaces: ['web', 'desktop'], plans: ['free', 'premium'] },
    caps: CAPS,
    range: { from: '2026-11-25', to: '2026-12-08' },
    totals: {
      from: '2026-11-25',
      to: '2026-12-08',
      days: [{ day: '2026-12-06', arms: { control: EMPTY_DAY, ads: ARM_DAY } }],
      totals: {
        control: { ...ARM_TOTAL, adsShown: 0, fillRate: 0, classifierCallsPerAd: null },
        ads: {
          ...ARM_TOTAL,
          cohorts: [
            {
              windowDays: 7,
              cohortSize: 200,
              retained: 50,
              upgraded: 4,
              retentionRate: 0.25,
              upgradeRate: 0.02,
            },
          ],
        },
      },
    },
    ...over,
  };
}

const CREATIVE = {
  id: ID,
  status: 'draft',
  locale: 'en',
  topics: ['travel'],
  title: 'Plan your next trip',
  body: 'A body.',
  ctaLabel: 'Learn more',
  href: '/pricing',
  imagePath: null,
  reviewedBy: null,
  reviewedAt: null,
  startsAt: null,
  endsAt: null,
  createdAt: '2026-12-08T00:00:00.000Z',
  lastChange: null,
};
const REVIEWED = {
  ...CREATIVE,
  reviewedBy: 'user_admin_1',
  reviewedAt: '2026-12-08T10:00:00.000Z',
};

const state = vi.hoisted(() => ({
  overview: null as unknown,
  creatives: null as unknown,
  failPost: null as Error | null,
}));

function sent(): Array<{ url: string; body: Record<string, unknown> }> {
  return http.requestJson.mock.calls
    .filter(([, init]) => (init as { method?: string } | undefined)?.method === 'POST')
    .map(([url, init]) => ({
      url: String(url),
      body: JSON.parse(String((init as { body: string }).body)) as Record<string, unknown>,
    }));
}

function lastConfirm(): ConfirmRequest {
  const calls = confirmStub.confirm.mock.calls;
  return calls[calls.length - 1]?.[0] as ConfirmRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  state.overview = overview();
  state.creatives = { creatives: [CREATIVE], viewer: 'user_admin_1' };
  state.failPost = null;
  http.requestJson.mockImplementation(async (url: string, init?: { method?: string }) => {
    if (init?.method === 'POST') {
      if (state.failPost) throw state.failPost;
      return {};
    }
    return String(url).startsWith('/api/admin/ads/creatives') ? state.creatives : state.overview;
  });
});

async function renderPanel() {
  render(<AdsPanel />);
  await screen.findByRole('group', { name: 'Master switch' });
}

describe('AdsPanel: when ads are off', () => {
  it('says nothing is served when no switch is defined, and still lets the catalogue be prepared', async () => {
    state.overview = overview({
      switches: ['ads.serving', 'ads.surface', 'ads.region', 'ads.provider.house'].map((key) =>
        SWITCH(key, { present: false, defaultVariant: null, updatedAt: null }),
      ),
      holdout: { registered: false, runningNow: false },
    });

    render(<AdsPanel />);

    expect(await screen.findByText('Ads are off. Nothing is served.')).toBeVisible();
    expect(screen.getAllByText('Not defined, closed')).toHaveLength(4);
    expect(await screen.findByRole('button', { name: 'New draft' })).toBeEnabled();
    expect(await screen.findByText('Plan your next trip')).toBeVisible();
  });

  it('says nothing is served when no holdout experiment is registered, even with a rule open', async () => {
    state.overview = overview({ holdout: { registered: false, runningNow: false } });

    render(<AdsPanel />);

    expect(await screen.findByText('Ads are off. Nothing is served.')).toBeVisible();
    expect(screen.getAllByText(/nobody is shown an ad/).length).toBeGreaterThan(0);
  });

  it.each([
    [
      'surface switch is not defined',
      { key: 'ads.surface', present: false, defaultVariant: null },
      'Surfaces',
    ],
    ['region switch is killed', { key: 'ads.region', killSwitch: true }, 'Regions'],
    ['house-ad switch serves off with no rule', { key: 'ads.provider.house' }, 'House ads'],
  ])('says nothing is served when the %s', async (_label, change, name) => {
    state.overview = overview({
      switches: (overview().switches as Array<{ key: string }>).map((entry) =>
        entry.key === change.key ? { ...entry, ...change } : entry,
      ),
    });

    render(<AdsPanel />);

    expect(await screen.findByText('Ads are off. Nothing is served.')).toBeVisible();
    expect(screen.getByText(new RegExp(`${name}.* not`))).toBeVisible();
  });

  it('says ads are off except for the override accounts that standing overrides serve', async () => {
    state.overview = overview({ overrideServed: { accounts: 2, workspaces: 0 } });

    render(<AdsPanel />);

    expect(
      await screen.findByText('Ads are off for everyone except 2 override accounts.'),
    ).toBeVisible();
    expect(screen.queryByText('Ads are off. Nothing is served.')).toBeNull();
  });

  it('counts one override account and a workspace in the singular, and names no one', async () => {
    state.overview = overview({ overrideServed: { accounts: 1, workspaces: 1 } });

    render(<AdsPanel />);

    expect(
      await screen.findByText(
        'Ads are off for everyone except 1 override account and 1 override workspace.',
      ),
    ).toBeVisible();
  });

  it('keeps saying nothing is served when overrides exist but the holdout is not running', async () => {
    state.overview = overview({
      overrideServed: { accounts: 3, workspaces: 0 },
      holdout: { registered: true, runningNow: false },
    });

    render(<AdsPanel />);

    expect(await screen.findByText('Ads are off. Nothing is served.')).toBeVisible();
    expect(
      screen.getByText(
        "Overrides open the switches for 3 override accounts, but the holdout experiment isn't running, so nobody sees an ad.",
      ),
    ).toBeVisible();
  });

  it('names the override accounts when no holdout is registered for them', async () => {
    state.overview = overview({
      overrideServed: { accounts: 1, workspaces: 0 },
      holdout: { registered: false, runningNow: false },
    });

    render(<AdsPanel />);

    expect(await screen.findByText('Ads are off. Nothing is served.')).toBeVisible();
    expect(
      screen.getByText(
        "Overrides open the switches for 1 override account, but there's no holdout experiment, so nobody sees an ad.",
      ),
    ).toBeVisible();
  });

  it('says ads can be served only when every switch admits someone and the holdout runs', async () => {
    state.overview = overview({
      switches: (overview().switches as Array<{ key: string }>).map((entry) =>
        entry.key === 'ads.serving' ? entry : { ...entry, defaultVariant: 'on' },
      ),
    });

    render(<AdsPanel />);

    expect(
      await screen.findByText('Ads can be served to the accounts the switches admit.'),
    ).toBeVisible();
  });

  it('says so when the controls cannot be loaded, and keeps the catalogue', async () => {
    http.requestJson.mockImplementation(async (url: string) => {
      if (String(url).startsWith('/api/admin/ads/creatives')) return state.creatives;
      return {};
    });

    render(<AdsPanel />);

    expect(await screen.findByText('Could not load the ads controls.')).toBeVisible();
    expect(await screen.findByText('Plan your next trip')).toBeVisible();
  });

  it('shows the refusal a non-admin would get, as an error, with no controls', async () => {
    http.requestJson.mockRejectedValue(Object.assign(new Error('Not found.'), { status: 404 }));

    render(<AdsPanel />);

    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Stop ads for everyone' })).toBeNull();
  });
});

describe('AdsPanel: switches', () => {
  it('shows each switch with its state and its targeting, and only counts named accounts', async () => {
    await renderPanel();

    const master = screen.getByRole('group', { name: 'Master switch' });
    expect(within(master).getByText('Serves off by default')).toBeVisible();
    expect(within(master).getByText(/Plans: free/)).toHaveTextContent(
      'Plans: free, Surfaces: web, Countries: US, CA, 3 named accounts, Rollout: 5%',
    );
    for (const name of ['Surfaces', 'Regions', 'House ads']) {
      expect(screen.getByRole('group', { name })).toBeVisible();
    }
    expect(screen.getByRole('group', { name: 'Holdout experiment' })).toHaveTextContent(
      'Registered and running now.',
    );
    expect(screen.getByText(/The code allows web, desktop/)).toBeVisible();
  });

  it('reads a ramp, a staff-only rule and an engaged kill switch', async () => {
    state.overview = overview({
      switches: [
        SWITCH('ads.serving', {
          killSwitch: true,
          ruleCount: 1,
          rules: [
            {
              ...PILOT_RULE,
              plans: [],
              surfaces: [],
              countries: [],
              namedAccounts: 0,
              internalStaffOnly: true,
              rollout: {
                kind: 'ramp',
                fromPercentage: 0,
                toPercentage: 50,
                startAt: 'a',
                endAt: 'b',
              },
            },
          ],
        }),
      ],
    });

    render(<AdsPanel />);

    expect(await screen.findByText('Kill switch engaged')).toBeVisible();
    expect(screen.getByText(/Staff only, Rollout: 0% to 50%/)).toBeVisible();
    expect(screen.getByText('Ads are stopped by the kill switch.')).toBeVisible();
  });

  it('has no second editor: the switches section holds no input, and a link scrolls to the flag editor', async () => {
    const target = document.createElement('h2');
    target.id = 'feature-flags-title';
    const scrollIntoView = vi.fn();
    target.scrollIntoView = scrollIntoView;
    document.body.append(target);

    await renderPanel();
    const section = screen.getByRole('region', { name: 'Ads switches' });
    expect(within(section).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(section).queryAllByRole('checkbox')).toHaveLength(0);
    fireEvent.click(
      within(section).getByRole('button', { name: 'Change targeting in the flag editor' }),
    );

    expect(scrollIntoView).toHaveBeenCalled();
    target.remove();
  });
});

describe('AdsPanel: kill switch', () => {
  it('engages only after the phrase is typed, names the consequence, and sends the phrase', async () => {
    await renderPanel();
    const section = screen.getByRole('region', { name: 'Ads kill switch' });
    const stop = within(section).getByRole('button', { name: 'Stop ads for everyone' });

    expect(stop).toBeDisabled();
    fireEvent.change(within(section).getByLabelText(`Type ${PHRASE} to confirm`), {
      target: { value: 'turn off chat' },
    });
    expect(stop).toBeDisabled();
    fireEvent.change(within(section).getByLabelText(`Type ${PHRASE} to confirm`), {
      target: { value: PHRASE },
    });
    fireEvent.click(stop);

    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(lastConfirm()).toMatchObject({ destructive: true, confirmLabel: 'Stop ads' });
    expect(lastConfirm().description).toContain(
      'Ads stop for everyone within about 30 seconds. Cards already showing stay until the next message or reload. People can still see their ads data. Ads stay off until you release the switch.',
    );
    expect(sent()[0]).toEqual({
      url: '/api/admin/ads',
      body: { killSwitch: 'engage', confirm: PHRASE },
    });
    expect(await screen.findByText('Ads are stopped.')).toBeVisible();
  });

  it('releases an engaged switch after a confirmation and sends no phrase', async () => {
    state.overview = overview({
      switches: [SWITCH('ads.serving', { killSwitch: true })],
      killSwitchLastChange: {
        actorLabel: 'ops@example.com',
        at: '2026-12-08T10:00:00.000Z',
        status: 'killed',
        after: ['engaged'],
        before: ['released'],
      },
    });

    render(<AdsPanel />);
    const section = await screen.findByRole('region', { name: 'Ads kill switch' });
    expect(within(section).getByText(/Engaged by ops@example\.com/)).toBeVisible();
    fireEvent.click(within(section).getByRole('button', { name: 'Release the kill switch' }));

    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(lastConfirm()).toMatchObject({ destructive: false, confirmLabel: 'Release' });
    expect(sent()[0]?.body).toEqual({ killSwitch: 'release' });
  });

  it('does not credit a targeting edit as a release', async () => {
    state.overview = overview({
      killSwitchLastChange: {
        actorLabel: 'editor@example.com',
        at: '2026-12-08T10:00:00.000Z',
        status: 'updated',
        before: [],
        after: [],
      },
    });

    render(<AdsPanel />);
    const section = await screen.findByRole('region', { name: 'Ads kill switch' });

    expect(within(section).getByText(/Never changed in this console/)).toBeVisible();
    expect(section.textContent).not.toContain('editor@example.com');
  });

  it('says so when the server refuses, and leaves the phrase typed', async () => {
    state.failPost = Object.assign(new Error('Type "turn off ads" to confirm.'), { status: 422 });
    await renderPanel();
    const input = screen.getByLabelText(`Type ${PHRASE} to confirm`);
    fireEvent.change(input, { target: { value: PHRASE } });

    fireEvent.click(screen.getByRole('button', { name: 'Stop ads for everyone' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Type "turn off ads" to confirm.');
    expect(input).toHaveValue(PHRASE);
  });
});

describe('AdsPanel: caps and deadlines', () => {
  it('shows each value and where it comes from, with no input that does nothing', async () => {
    await renderPanel();
    const section = screen.getByRole('region', { name: 'Ads caps and deadlines' });

    expect(within(section).getByText('Ads per person per day')).toBeVisible();
    expect(within(section).getByText('Deployment setting ADS_MAX_PER_CONVERSATION')).toBeVisible();
    expect(
      within(section).getByText(/ADS_MIN_ANSWERS_BETWEEN is set but out of bounds/),
    ).toBeVisible();
    expect(within(section).getByText('3,000 ms')).toBeVisible();
    expect(
      within(section).getByText(
        'Read only. They become editable here when the governed settings store lands.',
      ),
    ).toBeVisible();
    expect(within(section).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(section).queryAllByRole('spinbutton')).toHaveLength(0);
    expect(within(section).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('AdsPanel: daily totals', () => {
  it('shows totals per arm, each day, and the return and upgrade comparison, with no person', async () => {
    await renderPanel();
    const section = screen.getByRole('region', { name: 'Ads statistics' });

    const totals = within(section).getByRole('table', { name: /Totals per arm/ });
    expect(within(totals).getByRole('row', { name: /With ads/ })).toHaveTextContent('10.0%');
    expect(within(totals).getByRole('row', { name: /Without ads/ })).toBeVisible();
    const days = within(section).getByRole('table', { name: 'Each day, per arm' });
    expect(within(days).getAllByText('2026-12-06')).toHaveLength(2);
    expect(within(days).getAllByText(/400 ms \/ 900 ms/)).toHaveLength(1);
    const cohorts = within(section).getByRole('table', { name: /Return and upgrade/ });
    expect(cohorts).toHaveTextContent('7-day');
    expect(cohorts).toHaveTextContent('50 (25.0%)');
    expect(cohorts).toHaveTextContent('4 (2.0%)');
    expect(section.textContent).not.toMatch(/user_|@/);
  });

  it('asks for another range and shows what comes back', async () => {
    await renderPanel();
    const section = screen.getByRole('region', { name: 'Ads statistics' });
    fireEvent.change(within(section).getByLabelText('From'), { target: { value: '2026-12-01' } });
    fireEvent.change(within(section).getByLabelText('To'), { target: { value: '2026-12-05' } });

    fireEvent.click(within(section).getByRole('button', { name: 'Show range' }));

    await waitFor(() =>
      expect(http.requestJson).toHaveBeenCalledWith('/api/admin/ads?from=2026-12-01&to=2026-12-05'),
    );
  });

  it('will not ask for a range that ends before it starts', async () => {
    await renderPanel();
    const section = screen.getByRole('region', { name: 'Ads statistics' });
    fireEvent.change(within(section).getByLabelText('From'), { target: { value: '2026-12-09' } });

    expect(within(section).getByRole('button', { name: 'Show range' })).toBeDisabled();
  });

  it('says there is nothing recorded for an empty range, and that totals failed when they did', async () => {
    state.overview = overview({
      totals: {
        from: '2026-11-25',
        to: '2026-12-08',
        days: [],
        totals: { control: ARM_TOTAL, ads: ARM_TOTAL },
      },
    });
    const { unmount } = render(<AdsPanel />);
    expect(
      await screen.findByText('No totals are recorded from 2026-11-25 to 2026-12-08.'),
    ).toBeVisible();
    unmount();

    state.overview = overview({ totals: null });
    render(<AdsPanel />);
    expect(await screen.findByText(/The daily totals could not be read/)).toBeVisible();
    expect(screen.getByRole('group', { name: 'Master switch' })).toBeVisible();
  });
});

describe('AdsPanel: house ads', () => {
  it('lists each ad with its status, language, topics, dates, reviewer and review time', async () => {
    state.creatives = {
      viewer: 'user_admin_1',
      creatives: [
        {
          ...REVIEWED,
          title: 'Reviewed draft',
          startsAt: '2026-12-10T00:00:00.000Z',
          lastChange: {
            actorLabel: 'ops@example.com',
            at: '2026-12-08T10:00:00.000Z',
            status: 'reviewed',
          },
        },
        { ...CREATIVE, id: 'b', title: 'Fresh draft' },
      ],
    };

    await renderPanel();

    const reviewed = await screen.findByRole('group', { name: 'Reviewed draft' });
    expect(reviewed).toHaveTextContent('Draft');
    expect(reviewed).toHaveTextContent('en, travel, Learn more to /pricing');
    expect(reviewed).toHaveTextContent('Reviewed by you on');
    expect(reviewed).toHaveTextContent('Last change: reviewed by ops@example.com');
    expect(reviewed).toHaveTextContent('to no end');
    expect(screen.getByRole('group', { name: 'Fresh draft' })).toHaveTextContent('Not reviewed');
    expect(screen.getByRole('group', { name: 'Fresh draft' })).toHaveTextContent('No dates set');
  });

  it('names another admin by the start of their account id, never an email or a name', async () => {
    state.creatives = {
      viewer: 'user_admin_1',
      creatives: [
        {
          ...REVIEWED,
          reviewedBy: 'user_2abcdefghijklmnop',
          lastChange: {
            actorLabel: 'other@example.com',
            at: '2026-12-08T10:00:00.000Z',
            status: 'not_applied',
          },
        },
      ],
    };

    await renderPanel();

    const row = await screen.findByRole('group', { name: 'Plan your next trip' });
    expect(row).toHaveTextContent('Reviewed by user_2abcdef… on');
    expect(row).not.toHaveTextContent('Reviewed by you');
    expect(row).toHaveTextContent('Last change: attempted, not applied by other@example.com');
  });

  it('offers the step each ad is at, and no more', async () => {
    state.creatives = {
      creatives: [
        { ...CREATIVE, id: 'a', title: 'Unreviewed draft' },
        { ...REVIEWED, id: 'b', title: 'Reviewed draft' },
        { ...REVIEWED, id: 'c', title: 'Approved ad', status: 'approved' },
        { ...CREATIVE, id: 'd', title: 'Paused ad', status: 'paused' },
        { ...REVIEWED, id: 'e', title: 'Re-reviewed paused ad', status: 'paused' },
      ],
    };

    await renderPanel();
    const buttons = async (name: string) =>
      within(await screen.findByRole('group', { name }))
        .getAllByRole('button')
        .map((button) => button.textContent);

    expect(await buttons('Unreviewed draft')).toEqual(['Edit', 'Record review']);
    expect(await buttons('Reviewed draft')).toEqual(['Edit', 'Approve']);
    expect(await buttons('Approved ad')).toEqual(['Edit', 'Pause']);
    expect(await buttons('Paused ad')).toEqual(['Edit', 'Review to resume']);
    expect(await buttons('Re-reviewed paused ad')).toEqual(['Edit', 'Resume']);
  });

  it('filters by status and says when the catalogue is empty', async () => {
    state.creatives = {
      creatives: [CREATIVE, { ...REVIEWED, id: 'c', title: 'Approved ad', status: 'approved' }],
    };
    await renderPanel();
    await screen.findByText('Approved ad');

    fireEvent.click(screen.getByRole('button', { name: 'Approved' }));
    expect(screen.queryByText('Plan your next trip')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Paused' }));
    expect(screen.getByText('No ads have that status.')).toBeVisible();
  });

  it('says so when there is no ad at all', async () => {
    state.creatives = { creatives: [] };

    await renderPanel();

    expect(
      await screen.findByText('No house ads yet. Create a draft to start the catalogue.'),
    ).toBeVisible();
  });

  it.each([
    [
      'Record review',
      CREATIVE,
      'review',
      /Records that you reviewed the ad\. It isn['’]t shown until it['’]s approved\./,
      false,
    ],
    [
      'Approve',
      REVIEWED,
      'approve',
      /The ad can be shown now, within its dates, to accounts the switches and the holdout allow\. Editing it returns it to draft\./,
      false,
    ],
    [
      'Pause',
      { ...REVIEWED, status: 'approved' },
      'pause',
      /The ad stops for new requests\. Cards already showing stay until the next message or reload\. To resume it, review and approve it again\./,
      true,
    ],
    [
      'Resume',
      { ...REVIEWED, status: 'paused' },
      'approve',
      /The ad can be shown now, within its dates, to accounts the switches and the holdout allow\. Editing it returns it to draft\./,
      false,
    ],
  ])(
    '%s asks first, names the consequence, and sends one step',
    async (button, creative, action, text, destructive) => {
      state.creatives = { creatives: [creative] };
      await renderPanel();

      fireEvent.click(await screen.findByRole('button', { name: button }));

      await waitFor(() => expect(sent()).toHaveLength(1));
      expect(lastConfirm().description).toMatch(text);
      expect(lastConfirm().destructive).toBe(destructive);
      expect(sent()[0]).toEqual({
        url: '/api/admin/ads/creatives',
        body: { action, id: ID },
      });
    },
  );

  it('shows the sentence the server gives when it refuses a step', async () => {
    state.creatives = { creatives: [CREATIVE] };
    state.failPost = Object.assign(new Error('Review the ad before approving it.'), {
      status: 409,
    });
    await renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Record review' }));

    expect(await screen.findByText('Review the ad before approving it.')).toBeVisible();
  });
});

describe('AdsPanel: creating and editing', () => {
  async function openNewDraft() {
    await renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'New draft' }));
    return screen.getByRole('form', { name: 'New house ad' });
  }

  function fill(
    form: HTMLElement,
    values: { title?: string; body?: string; cta?: string; href?: string },
  ) {
    if (values.title !== undefined)
      fireEvent.change(within(form).getByLabelText('Title'), { target: { value: values.title } });
    if (values.body !== undefined)
      fireEvent.change(within(form).getByLabelText('Body'), { target: { value: values.body } });
    if (values.cta !== undefined)
      fireEvent.change(within(form).getByLabelText('Button label'), {
        target: { value: values.cta },
      });
    if (values.href !== undefined)
      fireEvent.change(within(form).getByLabelText('Link on this site'), {
        target: { value: values.href },
      });
  }

  it('offers the twelve languages and the topic list from the contract', async () => {
    const form = await openNewDraft();

    expect(within(form).getByLabelText('Language').querySelectorAll('option')).toHaveLength(12);
    expect(within(form).getAllByRole('checkbox')).toHaveLength(10);
    expect(within(form).getByLabelText('Title')).toHaveAttribute('maxlength', '90');
    expect(within(form).getByLabelText('Body')).toHaveAttribute('maxlength', '300');
    expect(within(form).getByLabelText('Button label')).toHaveAttribute('maxlength', '40');
  });

  it.each([
    ['nothing filled in', {}, 'Add a title, a body and a button label.'],
    [
      'no topic',
      { title: 'T', body: 'B', cta: 'Go', href: '/pricing' },
      'Choose at least one topic.',
    ],
    [
      'a link off this site',
      { title: 'T', body: 'B', cta: 'Go', href: 'https://example.com' },
      'The link must be a path on this site, like /pricing.',
    ],
    [
      'a protocol-relative link',
      { title: 'T', body: 'B', cta: 'Go', href: '//example.com' },
      'The link must be a path on this site, like /pricing.',
    ],
  ])('refuses %s before asking the server', async (_label, values, message) => {
    const form = await openNewDraft();
    fill(form, values);
    if (message !== 'Choose at least one topic.') {
      // topics unset on purpose only for the topic case
      fireEvent.click(within(form).getAllByRole('checkbox')[0] as HTMLElement);
    }

    fireEvent.click(within(form).getByRole('button', { name: 'Create draft' }));

    expect(within(form).getByRole('alert')).toHaveTextContent(message);
    expect(confirmStub.confirm).not.toHaveBeenCalled();
    expect(sent()).toHaveLength(0);
  });

  it('creates a draft after a confirmation that says nothing is served until it is reviewed', async () => {
    const form = await openNewDraft();
    fill(form, {
      title: ' Plan a trip ',
      body: 'Go somewhere.',
      cta: 'Learn more',
      href: '/pricing',
    });
    fireEvent.click(within(form).getByLabelText('travel'));
    fireEvent.change(within(form).getByLabelText('Language'), { target: { value: 'de' } });

    fireEvent.click(within(form).getByRole('button', { name: 'Create draft' }));

    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(lastConfirm().description).toContain(
      "Starts as a draft. Nothing is shown until it's reviewed and approved.",
    );
    expect(sent()[0]).toEqual({
      url: '/api/admin/ads/creatives',
      body: {
        action: 'create',
        creative: {
          locale: 'de',
          topics: ['travel'],
          title: 'Plan a trip',
          body: 'Go somewhere.',
          ctaLabel: 'Learn more',
          href: '/pricing',
        },
      },
    });
    expect(await screen.findByText('Draft created.')).toBeVisible();
  });

  it('edits an approved ad only through a confirmation that says it goes back to draft', async () => {
    state.creatives = { creatives: [{ ...REVIEWED, status: 'approved' }] };
    await renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const form = screen.getByRole('form', { name: 'Edit house ad' });
    expect(within(form).getByLabelText('Title')).toHaveValue('Plan your next trip');
    expect(within(form).getByLabelText('travel')).toBeChecked();
    fill(form, { title: 'A better title' });

    fireEvent.click(within(form).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(lastConfirm().description).toContain(
      ". Saving returns it to draft, and it stops until it's reviewed and approved again.",
    );
    expect(lastConfirm().destructive).toBe(true);
    expect(sent()[0]?.body).toMatchObject({
      action: 'update',
      id: ID,
      creative: { title: 'A better title', href: '/pricing' },
    });
  });

  it('sends a window as UTC instants, and refuses one that ends before it starts', async () => {
    const form = await openNewDraft();
    fill(form, { title: 'T', body: 'B', cta: 'Go', href: '/pricing' });
    fireEvent.click(within(form).getByLabelText('travel'));
    fireEvent.change(within(form).getByLabelText('Starts (optional)'), {
      target: { value: '2026-12-10T10:00' },
    });
    fireEvent.change(within(form).getByLabelText('Ends (optional)'), {
      target: { value: '2026-12-09T10:00' },
    });

    fireEvent.click(within(form).getByRole('button', { name: 'Create draft' }));
    expect(within(form).getByRole('alert')).toHaveTextContent('The ad must end after it starts.');

    fireEvent.change(within(form).getByLabelText('Ends (optional)'), {
      target: { value: '2026-12-11T10:00' },
    });
    fireEvent.click(within(form).getByRole('button', { name: 'Create draft' }));

    await waitFor(() => expect(sent()).toHaveLength(1));
    const creative = sent()[0]?.body['creative'] as { startsAt: string; endsAt: string };
    expect(creative.startsAt).toBe(new Date('2026-12-10T10:00').toISOString());
    expect(creative.endsAt).toBe(new Date('2026-12-11T10:00').toISOString());
  });
});
