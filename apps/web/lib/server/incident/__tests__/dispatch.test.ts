import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  sendSupportEmail: vi.fn(),
  getKeyValueStore: vi.fn(),
  error: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/support/handoff/resend-client', () => ({
  sendSupportEmail: mocks.sendSupportEmail,
}));
vi.mock('@/lib/support/handoff/config', () => ({
  getHandoffConfig: () => ({ fallbackEmail: 'support@agiworkforce.com' }),
  isValidEmail: (value: string) => value.includes('@'),
}));
vi.mock('@/lib/server/key-value', () => ({ getKeyValueStore: mocks.getKeyValueStore }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: mocks.error, debug: vi.fn() },
}));

import { clearIncident, notifyIncident } from '../dispatch';
import {
  ONCALL_ESCALATE_AFTER_MINUTES_ENV,
  ONCALL_ROTATION_ENV,
  ONCALL_ROTATION_START_ENV,
} from '../on-call';
import { INCIDENT_CHANNEL_WEBHOOK_ENV, PAGER_WEBHOOK_ENV } from '../pager';
import {
  OUT_OF_BAND_WEBHOOK_ENV,
  STATUS_MIRROR_WRITE_URL_ENV,
  STATUS_MIRROR_URL_ENV,
  statusMirrorUrl,
} from '../out-of-band';

const NOW = new Date('2026-09-07T00:00:00.000Z');
const LATER = new Date('2026-09-07T00:20:00.000Z');

function memoryStore() {
  const values = new Map<string, unknown>();
  return {
    values,
    store: {
      get: vi.fn(async (key: string) => values.get(key) ?? null),
      set: vi.fn(async (key: string, value: unknown) => {
        values.set(key, value);
        return true;
      }),
      delete: vi.fn(async (key: string) => (values.delete(key) ? 1 : 0)),
    },
  };
}

const ALERT = {
  key: 'health-probe',
  severity: 'critical' as const,
  subject: '[AGI CRITICAL] production health unhealthy',
  text: 'Database unreachable.',
};

const originalEnv = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sendSupportEmail.mockResolvedValue({ delivered: true });
  mocks.getKeyValueStore.mockReturnValue(null);
  process.env[ONCALL_ROTATION_ENV] = 'ada:ada@agiworkforce.com,grace:grace@agiworkforce.com';
  process.env[ONCALL_ROTATION_START_ENV] = NOW.toISOString();
  process.env[ONCALL_ESCALATE_AFTER_MINUTES_ENV] = '10';
  delete process.env[PAGER_WEBHOOK_ENV];
  delete process.env[INCIDENT_CHANNEL_WEBHOOK_ENV];
  delete process.env[OUT_OF_BAND_WEBHOOK_ENV];
  delete process.env[STATUS_MIRROR_WRITE_URL_ENV];
  delete process.env[STATUS_MIRROR_URL_ENV];
  vi.unstubAllGlobals();
});

afterEach(() => {
  process.env = { ...originalEnv };
});

describe('incident dispatch', () => {
  it('addresses the responder the rotation says is holding the pager', async () => {
    const result = await notifyIncident(ALERT, NOW);

    expect(result.notified).toEqual(['ada']);
    expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendSupportEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'ada@agiworkforce.com' }),
    );
  });

  it('falls back to the monitored mailbox when no rotation is configured', async () => {
    delete process.env[ONCALL_ROTATION_ENV];

    const result = await notifyIncident(ALERT, NOW);

    expect(result.notified).toEqual(['support mailbox']);
    expect(mocks.sendSupportEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'support@agiworkforce.com' }),
    );
  });

  it('escalates to the second responder once the condition survives the window', async () => {
    const { store } = memoryStore();
    mocks.getKeyValueStore.mockReturnValue(store);

    const first = await notifyIncident(ALERT, NOW);
    const second = await notifyIncident(ALERT, LATER);

    expect(first.level).toBe(1);
    expect(second.level).toBe(3);
    expect(second.notified).toEqual(['ada', 'grace']);
  });

  it('starts the next incident of the same kind at level one once the last one cleared', async () => {
    const { store, values } = memoryStore();
    mocks.getKeyValueStore.mockReturnValue(store);

    await notifyIncident(ALERT, NOW);
    await clearIncident(ALERT.key);
    expect(values.size).toBe(0);

    await expect(notifyIncident(ALERT, LATER)).resolves.toMatchObject({ level: 1 });
  });

  it('stays at level one when no key-value store is available to remember the incident', async () => {
    await expect(notifyIncident(ALERT, LATER)).resolves.toMatchObject({ level: 1 });
  });

  it('posts to the pager and the incident channel when both are configured', async () => {
    process.env[PAGER_WEBHOOK_ENV] = 'https://pager.example.test/hook';
    process.env[INCIDENT_CHANNEL_WEBHOOK_ENV] = 'https://chat.example.test/hook';
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response('', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await notifyIncident(ALERT, NOW);

    expect(result.paged).toBe('paged');
    expect(result.channel).toBe('paged');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies.map((body) => body.source)).toEqual(['health-probe', 'incident-channel']);
    expect(bodies[0].target).toBe('ada');
  });

  it('reports an unconfigured pager rather than pretending someone was woken', async () => {
    const result = await notifyIncident(ALERT, NOW);

    expect(result.paged).toBe('unconfigured');
    expect(result.channel).toBe('unconfigured');
  });

  it('says nobody was told when the email, the pager and the channel all failed', async () => {
    mocks.sendSupportEmail.mockResolvedValue({ delivered: false, reason: 'no api key' });

    const result = await notifyIncident(ALERT, NOW);

    expect(result.delivery).toBe('undeliverable');
    expect(result.reason).toBe('no api key');
    expect(mocks.error).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'health-probe' }),
      expect.stringContaining('no human has been told'),
    );
  });

  it('reaches the responder on a transport that is not the email vendor when Resend is down', async () => {
    mocks.sendSupportEmail.mockResolvedValue({ delivered: false, reason: 'resend unreachable' });
    process.env[OUT_OF_BAND_WEBHOOK_ENV] = 'https://out-of-band.example.test/hook';
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response('', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await notifyIncident(ALERT, NOW);

    expect(result.outOfBand).toBe('paged');
    expect(result.delivery).toBe('delivered');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://out-of-band.example.test/hook');
    expect(mocks.error).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('no human has been told'),
    );
  });

  it('does not use the fallback transport when a channel already carried the alert', async () => {
    process.env[PAGER_WEBHOOK_ENV] = 'https://pager.example.test/hook';
    process.env[OUT_OF_BAND_WEBHOOK_ENV] = 'https://out-of-band.example.test/hook';
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response('', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await notifyIncident(ALERT, NOW);

    expect(result.outOfBand).toBe('unconfigured');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['the incident channel', INCIDENT_CHANNEL_WEBHOOK_ENV],
    ['the pager', PAGER_WEBHOOK_ENV],
  ])('reports delivered when only %s accepted the alert', async (_label, variable) => {
    mocks.sendSupportEmail.mockResolvedValue({ delivered: false, reason: 'no api key' });
    process.env[variable] = 'https://hook.example.test/hook';
    process.env[OUT_OF_BAND_WEBHOOK_ENV] = 'https://out-of-band.example.test/hook';
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response('', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await notifyIncident(ALERT, NOW);

    expect(result.delivery).toBe('delivered');
    expect(result.outOfBand).toBe('unconfigured');
    expect(result.reason).toBe('no api key');
    expect(fetchMock.mock.calls.map(([url]) => url)).not.toContain(
      'https://out-of-band.example.test/hook',
    );
    expect(mocks.error).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining('no human has been told'),
    );
  });

  it('publishes the incident to an origin this deployment does not serve', async () => {
    mocks.sendSupportEmail.mockResolvedValue({ delivered: false, reason: 'resend unreachable' });
    process.env[STATUS_MIRROR_WRITE_URL_ENV] = 'https://mirror.example.test/status.json';
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) => new Response('', { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await notifyIncident({ ...ALERT, publishStatus: true }, NOW);

    const mirrorCall = fetchMock.mock.calls.find(
      ([url]) => url === 'https://mirror.example.test/status.json',
    );
    expect(mirrorCall?.[1]).toMatchObject({ method: 'PUT' });
    const body = String((mirrorCall?.[1] as RequestInit).body);
    expect(JSON.parse(body)).toMatchObject({
      publishedAt: NOW.toISOString(),
      status: 'disrupted',
      headline: 'AGI is not available',
    });
    expect(body).not.toContain(ALERT.subject);
    expect(body).not.toContain(ALERT.text);
  });

  it.each([
    ['says nothing about it', {}],
    ['marks it internal', { publishStatus: false }],
  ])(
    'keeps an incident off the public status mirror when the caller %s',
    async (_label, choice) => {
      mocks.sendSupportEmail.mockResolvedValue({ delivered: false, reason: 'resend unreachable' });
      process.env[STATUS_MIRROR_WRITE_URL_ENV] = 'https://mirror.example.test/status.json';
      const fetchMock = vi.fn(
        async (_url: string, _init?: RequestInit) => new Response('', { status: 200 }),
      );
      vi.stubGlobal('fetch', fetchMock);

      const result = await notifyIncident({ ...ALERT, ...choice }, NOW);

      expect(
        fetchMock.mock.calls.some(([url]) => url === 'https://mirror.example.test/status.json'),
      ).toBe(false);
      expect(result.delivery).toBe('undeliverable');
    },
  );

  it('still says nobody was told when the fallback transport also fails', async () => {
    mocks.sendSupportEmail.mockResolvedValue({ delivered: false, reason: 'no api key' });
    process.env[OUT_OF_BAND_WEBHOOK_ENV] = 'https://out-of-band.example.test/hook';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 500 })),
    );

    const result = await notifyIncident(ALERT, NOW);

    expect(result.outOfBand).toBe('failed');
    expect(result.delivery).toBe('undeliverable');
    expect(mocks.error).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'health-probe' }),
      expect.stringContaining('no human has been told'),
    );
  });

  it('reports no status mirror rather than a broken link when none is configured', () => {
    expect(statusMirrorUrl()).toBeUndefined();
    process.env[STATUS_MIRROR_URL_ENV] = 'https://status.example.test';
    expect(statusMirrorUrl()).toBe('https://status.example.test');
  });

  it('carries the escalation level into the text a responder reads', async () => {
    await notifyIncident(ALERT, NOW);

    expect(mocks.sendSupportEmail).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining('Escalation level 1') }),
    );
  });

  describe('an incident that is still open', () => {
    const MINUTE_MS = 60_000;
    const at = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE_MS);
    const WARNING = { ...ALERT, severity: 'warning' as const };

    async function everyTenMinutesForADay(alert: Parameters<typeof notifyIncident>[0]) {
      for (let run = 0; run < 144; run += 1) await notifyIncident(alert, at(run * 10));
    }

    beforeEach(() => {
      const { store } = memoryStore();
      mocks.getKeyValueStore.mockReturnValue(store);
      delete process.env[ONCALL_ROTATION_ENV];
    });

    it('mails an unchanged warning once in a day', async () => {
      await everyTenMinutesForADay(WARNING);

      expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);
    });

    it('repeats an unchanged critical incident after an hour, then ever less often', async () => {
      const sentAt: number[] = [];
      for (let run = 0; run < 144; run += 1) {
        const { suppressed } = await notifyIncident(ALERT, at(run * 10));
        if (!suppressed) sentAt.push(run * 10);
      }

      expect(sentAt).toEqual([0, 60, 170, 390, 830]);
    });

    it('repeats a critical incident that an hourly job reports a little early', async () => {
      await notifyIncident(ALERT, at(0));

      await notifyIncident(ALERT, at(59.5));

      expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(2);
    });

    it('mails again when an escalation adds a person', async () => {
      process.env[ONCALL_ROTATION_ENV] = 'ada:ada@agiworkforce.com,grace:grace@agiworkforce.com';

      await notifyIncident(WARNING, at(0));
      const second = await notifyIncident(WARNING, at(10));
      const third = await notifyIncident(WARNING, at(30));

      expect(second.notified).toEqual(['ada', 'grace']);
      expect(second.suppressed).toBeUndefined();
      expect(third.suppressed).toBe(true);
    });

    it('answers a run it did not mail as delivered, with what the last mail did', async () => {
      process.env[PAGER_WEBHOOK_ENV] = 'https://pager.example.test/hook';
      const fetchMock = vi.fn(async () => new Response('', { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      const first = await notifyIncident(WARNING, at(0));

      const second = await notifyIncident(WARNING, at(5));

      expect(first.suppressed).toBeUndefined();
      expect(second).toMatchObject({ delivery: 'delivered', paged: 'paged', suppressed: true });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('tries again on the next run when the last one reached nobody', async () => {
      mocks.sendSupportEmail.mockResolvedValueOnce({ delivered: false, reason: 'no api key' });

      const first = await notifyIncident(WARNING, at(0));
      const second = await notifyIncident(WARNING, at(5));

      expect(first.delivery).toBe('undeliverable');
      expect(second).toMatchObject({ delivery: 'delivered' });
      expect(second.suppressed).toBeUndefined();
      expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(2);
    });

    it('mails at once when what is wrong changes under the same key', async () => {
      await notifyIncident({ ...WARNING, subject: 'error budget burning, Search' }, at(0));
      await notifyIncident({ ...WARNING, subject: 'error budget burning, Search, Chat' }, at(5));

      expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(2);
    });

    it('does not mail every run when two states alternate', async () => {
      for (let run = 0; run < 10; run += 1) {
        await notifyIncident(
          { ...WARNING, subject: run % 2 ? 'stripe' : 'stripe, voice' },
          at(run),
        );
      }

      expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(2);
    });

    it('mails at once when a warning turns critical', async () => {
      await notifyIncident(WARNING, at(0));
      await notifyIncident(ALERT, at(5));

      expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(2);
    });

    it.each(['get', 'set'] as const)('mails every run when the store cannot %s', async (method) => {
      const { store } = memoryStore();
      store[method].mockRejectedValue(new Error('redis is down'));
      mocks.getKeyValueStore.mockReturnValue(store);

      await notifyIncident(WARNING, at(0));
      await notifyIncident(WARNING, at(5));

      expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(2);
    });

    it('mails when the stored state is from a release that did not record what was sent', async () => {
      const { store, values } = memoryStore();
      values.set('agi-incident:health-probe', { firstNotifiedAtMs: NOW.getTime(), level: 1 });
      mocks.getKeyValueStore.mockReturnValue(store);

      await notifyIncident(WARNING, at(5));

      expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);
    });

    describe('made of several conditions', () => {
      const report = (minutes: number, conditions: Record<string, number>) =>
        notifyIncident(
          { ...WARNING, subject: Object.keys(conditions).join(), conditions },
          at(minutes),
        );

      it('mails when a condition is a whole step worse, and not for less', async () => {
        await report(0, { chat: 1 });
        expect((await report(60, { chat: 1.9 })).suppressed).toBe(true);
        expect((await report(120, { chat: 2 })).suppressed).toBeUndefined();
        expect((await report(180, { chat: 2.9 })).suppressed).toBe(true);
      });

      it('mails when a condition joins, and not when one leaves', async () => {
        await report(0, { chat: 1 });
        expect((await report(60, { chat: 1, search: 1 })).suppressed).toBeUndefined();
        expect((await report(120, { chat: 1 })).suppressed).toBe(true);
      });

      it('mails when a condition returns after an hour, while another one stands', async () => {
        await report(0, { chat: 1, search: 1 });
        await report(60, { search: 1 });

        expect((await report(120, { chat: 1, search: 1 })).suppressed).toBeUndefined();
      });

      it('does not mail for a condition that comes and goes within the hour', async () => {
        await report(0, { chat: 1, search: 1 });
        for (let run = 1; run < 18; run += 1) {
          await report(run * 10, run % 2 ? { search: 1 } : { chat: 1, search: 1 });
        }

        expect(mocks.sendSupportEmail).toHaveBeenCalledTimes(1);
      });

      it('mails when a condition got better and then a whole step worse again', async () => {
        await report(0, { chat: 4 });
        expect((await report(60, { chat: 1 })).suppressed).toBe(true);
        expect((await report(120, { chat: 4 })).suppressed).toBeUndefined();
      });

      it('tries a worse condition again when nobody could be told about it', async () => {
        await report(0, { chat: 1 });
        mocks.sendSupportEmail.mockResolvedValueOnce({ delivered: false, reason: 'down' });
        await report(60, { chat: 3 });

        expect((await report(120, { chat: 3 })).suppressed).toBeUndefined();
      });
    });
  });
});
