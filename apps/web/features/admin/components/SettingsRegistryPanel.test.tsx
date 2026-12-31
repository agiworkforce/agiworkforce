import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
type UiModule = typeof import('@agiworkforce/ui');

type ConfirmRequest = { title: string; description: string; onConfirm: () => unknown };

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
const stepUp = vi.hoisted(() => ({ sendWithStepUp: vi.fn(async () => ({ setting: {} })) }));
vi.mock('./staff-admin-request', () => stepUp);
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: vi.fn(), dialog: null }),
}));

import SettingsRegistryPanel, { ServicesPanel } from './SettingsRegistryPanel';

const BASE = {
  store: 'platform_settings',
  type: 'decimal',
  unit: 'ratio',
  min: 1,
  max: 3,
  options: null,
  envVar: null,
  envValue: null,
  problem: null,
  editable: false,
  manageCapability: 'model_routing.apply',
  auditLabel: 'route health gate changed',
  consumer: 'The route health gate',
  lastChange: null,
  rollback: null,
};

const GATE = {
  ...BASE,
  key: 'route_health_max_ttft_p95_ratio',
  label: 'Route health gate: first token time',
  description: 'How many times slower a route may be.',
  area: 'routing',
  default: 1.25,
  value: 1.5,
  source: 'override',
  editable: true,
  lastChange: {
    actorId: 'user_ceo',
    actorLabel: 'ceo@example.com',
    at: '2026-12-08T10:00:00.000Z',
    status: 'set',
    before: ['route_health_max_ttft_p95_ratio=null'],
    after: ['route_health_max_ttft_p95_ratio=1.5'],
  },
  rollback: { value: null, confirmPhrase: null },
};

const RETENTION = {
  ...BASE,
  key: 'AGI_PRODUCT_ANALYTICS_RETENTION_DAYS',
  label: 'Product analytics retention',
  description: 'How many days of raw events are kept.',
  area: 'privacy',
  type: 'integer',
  unit: 'days',
  min: 7,
  max: 180,
  default: 180,
  value: 120,
  source: 'env',
  envVar: 'AGI_PRODUCT_ANALYTICS_RETENTION_DAYS',
  envValue: '120',
  editable: true,
  manageCapability: 'settings.manage_platform',
  rollback: { value: 90, confirmPhrase: 'delete older analytics' },
};

const ADS = {
  ...BASE,
  key: 'ADS_MAX_PER_DAY',
  label: 'Ads per person per day',
  description: 'The most ads one person may be shown.',
  area: 'ads',
  type: 'integer',
  unit: 'count',
  min: 0,
  max: 50,
  default: 3,
  value: 3,
  source: 'default',
  consumer: null,
  manageCapability: 'ads.manage',
};

const LIMIT = {
  ...BASE,
  store: 'staff_limits',
  key: 'finance_refund_max_microusd',
  label: 'Finance: largest refund',
  description: 'The most Finance may refund in one action.',
  area: 'staff_limits',
  type: 'integer',
  unit: 'microusd',
  min: 0,
  max: 9_007_199_254_740_991,
  default: 100_000_000,
  value: 100_000_000,
  source: 'default',
  editable: false,
  manageCapability: 'staff.grant_roles',
};

const SEARCH = {
  ...BASE,
  key: 'service_web_search',
  label: 'Web search in chat',
  description: 'How a search is bought when a chat needs the web.',
  area: 'services',
  type: 'enum',
  unit: null,
  min: null,
  max: null,
  options: ['perplexity-fast', 'perplexity-standard'],
  choices: [
    { value: 'perplexity-fast', name: 'Fast Search', cost: '0.1¢ a search', unavailable: null },
    {
      value: 'perplexity-standard',
      name: 'Standard search',
      cost: '0.5¢ a search',
      unavailable: null,
    },
  ],
  default: 'perplexity-fast',
  value: 'perplexity-fast',
  source: 'default',
  editable: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  http.requestJson.mockImplementation(async () => ({
    storeAvailable: true,
    settings: [LIMIT, SEARCH, GATE, RETENTION, ADS],
  }));
});

const card = (name: string) => screen.getByRole('group', { name });

describe('SettingsRegistryPanel', () => {
  it('groups settings by area and shows value, source, default, bounds, reader and last change', async () => {
    render(<SettingsRegistryPanel />);
    const gate = await waitFor(() => card('Route health gate: first token time'));
    expect(screen.getByRole('heading', { name: 'Routing' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Staff limits' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Ads' })).toBeTruthy();
    expect(
      within(gate).getByText(/Set in this console\. Default 1\.25\. Allowed 1 to 3/),
    ).toBeTruthy();
    expect(within(gate).getByText(/Last changed by ceo@example\.com/)).toBeTruthy();
    expect(within(gate).getByText(/Read by The route health gate/)).toBeTruthy();
    expect(
      within(card('Product analytics retention')).getByText(
        /AGI_PRODUCT_ANALYTICS_RETENTION_DAYS=120 in this deployment/,
      ),
    ).toBeTruthy();
    expect(
      within(card('Ads per person per day')).getByText('Nothing reads this setting yet.'),
    ).toBeTruthy();
    expect(within(card('Finance: largest refund')).getByText('$100')).toBeTruthy();
  });

  it('offers no control on a setting the role may only read, and says who changes it', async () => {
    render(<SettingsRegistryPanel />);
    const limit = await waitFor(() => card('Finance: largest refund'));
    expect(within(limit).queryByRole('button', { name: 'Change' })).toBeNull();
    expect(within(limit).getByText(/Changing it needs the CEO\./)).toBeTruthy();
  });

  it('sends a change bound to the setting and value, after a confirmation that names the effect', async () => {
    render(<SettingsRegistryPanel />);
    const gate = await waitFor(() => card('Route health gate: first token time'));
    const change = within(gate).getByRole('button', { name: 'Change' }) as HTMLButtonElement;
    expect(change.disabled).toBe(true);

    fireEvent.change(within(gate).getByLabelText('New value'), { target: { value: '9' } });
    expect(change.disabled).toBe(true);
    expect(within(gate).getByText(/from 1 to 3/)).toBeTruthy();

    fireEvent.change(within(gate).getByLabelText('New value'), { target: { value: '2' } });
    fireEvent.click(change);
    expect(confirmStub.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Change route health gate: first token time to 2?',
        description: expect.stringContaining('within seconds'),
      }),
    );
    await waitFor(() =>
      expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
        expect.anything(),
        '/api/admin/settings',
        'POST',
        { action: 'set', key: 'route_health_max_ttft_p95_ratio', value: 2 },
        'setting|route_health_max_ttft_p95_ratio|set|2',
        expect.any(String),
      ),
    );
  });

  it('asks for the typed phrase before the retention window can be shortened, and sends it', async () => {
    render(<SettingsRegistryPanel />);
    const retention = await waitFor(() => card('Product analytics retention'));
    fireEvent.change(within(retention).getByLabelText('New value'), { target: { value: '90' } });
    const change = within(retention).getByRole('button', { name: 'Change' }) as HTMLButtonElement;
    expect(change.disabled).toBe(true);
    fireEvent.change(within(retention).getByLabelText(/Type delete older analytics/), {
      target: { value: 'delete older analytics' },
    });
    expect(change.disabled).toBe(false);
    fireEvent.click(change);
    await waitFor(() =>
      expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
        expect.anything(),
        '/api/admin/settings',
        'POST',
        {
          action: 'set',
          key: 'AGI_PRODUCT_ANALYTICS_RETENTION_DAYS',
          value: 90,
          confirm: 'delete older analytics',
        },
        'setting|AGI_PRODUCT_ANALYTICS_RETENTION_DAYS|set|90',
        expect.any(String),
      ),
    );
  });

  it('rolls back to the recorded value, sending the value it was shown', async () => {
    render(<SettingsRegistryPanel />);
    const gate = await waitFor(() => card('Route health gate: first token time'));
    fireEvent.click(within(gate).getByRole('button', { name: 'Roll back to the default' }));
    await waitFor(() =>
      expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
        expect.anything(),
        '/api/admin/settings',
        'POST',
        { action: 'rollback', key: 'route_health_max_ttft_p95_ratio', expected: null },
        'setting|route_health_max_ttft_p95_ratio|rollback|default',
        expect.any(String),
      ),
    );
  });

  it('asks for the typed phrase before a rollback that would shorten the retention, and sends it', async () => {
    render(<SettingsRegistryPanel />);
    const retention = await waitFor(() => card('Product analytics retention'));
    const rollback = within(retention).getByRole('button', {
      name: 'Roll back to 90 days',
    }) as HTMLButtonElement;
    expect(rollback.disabled).toBe(true);
    fireEvent.change(
      within(retention).getByLabelText(/To roll back, type delete older analytics/),
      {
        target: { value: 'delete older analytics' },
      },
    );
    expect(rollback.disabled).toBe(false);
    fireEvent.click(rollback);
    await waitFor(() =>
      expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
        expect.anything(),
        '/api/admin/settings',
        'POST',
        {
          action: 'rollback',
          key: 'AGI_PRODUCT_ANALYTICS_RETENTION_DAYS',
          expected: 90,
          confirm: 'delete older analytics',
        },
        'setting|AGI_PRODUCT_ANALYTICS_RETENTION_DAYS|rollback|90',
        expect.any(String),
      ),
    );
  });

  it('says so when the settings store could not be read', async () => {
    http.requestJson.mockImplementation(async () => ({ storeAvailable: false, settings: [GATE] }));
    render(<SettingsRegistryPanel />);
    expect(
      await screen.findByText(
        /Couldn['’]t load settings\. Defaults are shown, and only staff limits can change\./,
      ),
    ).toBeTruthy();
  });
});

describe('ServicesPanel', () => {
  it('shows the services alone, each choice with its price, and the general panel leaves them out', async () => {
    const { unmount } = render(<ServicesPanel />);
    const search = await waitFor(() => card('Web search in chat'));
    expect(screen.getAllByRole('group')).toHaveLength(1);
    expect(
      within(within(search).getByLabelText('Web search in chat'))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Fast Search, 0.1¢ a search', 'Standard search, 0.5¢ a search']);
    unmount();

    render(<SettingsRegistryPanel />);
    await waitFor(() => card('Route health gate: first token time'));
    expect(screen.queryByRole('group', { name: 'Web search in chat' })).toBeNull();
  });

  it('changes a service by picking it, and asks first with its plain name', async () => {
    render(<ServicesPanel />);
    const search = await waitFor(() => card('Web search in chat'));
    const change = within(search).getByRole('button', { name: 'Change' }) as HTMLButtonElement;
    expect(change.disabled).toBe(true);

    fireEvent.change(within(search).getByLabelText('Web search in chat'), {
      target: { value: 'perplexity-standard' },
    });
    fireEvent.click(change);

    expect(confirmStub.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Web search in chat: use Standard search?' }),
    );
    await waitFor(() =>
      expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
        expect.anything(),
        '/api/admin/settings',
        'POST',
        { action: 'set', key: 'service_web_search', value: 'perplexity-standard' },
        'setting|service_web_search|set|"perplexity-standard"',
        expect.any(String),
      ),
    );
  });

  it('goes back to what the last change replaced', async () => {
    http.requestJson.mockImplementation(async () => ({
      storeAvailable: true,
      settings: [
        { ...SEARCH, value: 'perplexity-standard', rollback: { value: null, confirmPhrase: null } },
      ],
    }));
    render(<ServicesPanel />);
    const search = await waitFor(() => card('Web search in chat'));
    fireEvent.click(within(search).getByRole('button', { name: 'Undo' }));
    expect(confirmStub.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Web search in chat: use Fast Search?' }),
    );
    await waitFor(() =>
      expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
        expect.anything(),
        '/api/admin/settings',
        'POST',
        { action: 'rollback', key: 'service_web_search', expected: null },
        'setting|service_web_search|rollback|default',
        expect.any(String),
      ),
    );
  });

  it('shows a role that may only read the choice, without a way to change it', async () => {
    http.requestJson.mockImplementation(async () => ({
      storeAvailable: true,
      settings: [{ ...SEARCH, editable: false }],
    }));
    render(<ServicesPanel />);
    const search = await waitFor(() => card('Web search in chat'));
    expect(within(search).queryByRole('button')).toBeNull();
    expect(
      (within(search).getByLabelText('Web search in chat') as HTMLSelectElement).disabled,
    ).toBe(true);
  });

  it('says beside the job why it did not change', async () => {
    stepUp.sendWithStepUp.mockRejectedValueOnce(new Error('Too many requests.'));
    render(<ServicesPanel />);
    const search = await waitFor(() => card('Web search in chat'));
    fireEvent.change(within(search).getByLabelText('Web search in chat'), {
      target: { value: 'perplexity-standard' },
    });
    fireEvent.click(within(search).getByRole('button', { name: 'Change' }));

    expect(await within(search).findByRole('alert')).toBeTruthy();
  });
});
