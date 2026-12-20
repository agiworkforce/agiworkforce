import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONNECTOR_GOOGLE_ACCOUNT_CAP_CODE,
  CONNECTOR_GOOGLE_ACCOUNT_CAP_MESSAGE,
  CONNECTORS_COMING_SOON_MESSAGE,
} from '@agiworkforce/types';

const { tally, holds, store } = vi.hoisted(() => ({
  tally: vi.fn(),
  holds: vi.fn(),
  store: { value: null as unknown, get: vi.fn(), set: vi.fn() },
}));

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
type OAuthStoreModule = typeof import('@/lib/connectors/oauth-store');
type KeyValueModule = typeof import('@/lib/server/key-value');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/connectors/oauth-store', async (importOriginal) => ({
  ...(await importOriginal<OAuthStoreModule>()),
  tallyConnectorAccountGrants: tally,
  userHoldsConnectorGrantOrAuthorization: holds,
}));
let storeConfigured = true;
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<KeyValueModule>()),
  getKeyValueStore: () => (storeConfigured ? store : null),
}));

import {
  readGoogleAccountGateConfig,
  DEFAULT_GOOGLE_NEW_ACCOUNT_LIMIT,
} from '../google-account-gate-config';
import {
  __resetGoogleAccountGateForTests,
  countGoogleAccounts,
  googleAccountGateRefusalFor,
  googleAccountGateState,
  readGoogleAccountCount,
  withheldGoogleConnectors,
} from '../google-account-gate';

const ON = { enabled: true, limit: 3, invalid: [] };

function grants(count: number) {
  return {
    grants: Array.from({ length: count }, (_, index) => ({
      connectorId: 'gmail',
      account: `person${index}@example.com`,
      grants: 1,
    })),
    pendingPeople: 0,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  __resetGoogleAccountGateForTests();
  storeConfigured = true;
  store.value = null;
  store.get.mockImplementation(async () => store.value);
  store.set.mockImplementation(async (_key: string, value: unknown) => {
    store.value = value;
    return true;
  });
  holds.mockResolvedValue(false);
});

describe('countGoogleAccounts', () => {
  it('counts one Google account once across Gmail, Calendar and Drive, ignoring case', () => {
    expect(
      countGoogleAccounts(
        [
          { connectorId: 'gmail', account: 'a@example.com', grants: 1 },
          { connectorId: 'google-calendar', account: 'A@Example.com', grants: 1 },
          { connectorId: 'google-drive', account: 'a@example.com', grants: 2 },
          { connectorId: 'google-drive', account: 'b@example.com', grants: 1 },
        ],
        0,
      ),
    ).toBe(2);
  });

  it('counts every unlabelled grant as its own account, never fewer', () => {
    expect(
      countGoogleAccounts(
        [
          { connectorId: 'gmail', account: null, grants: 3 },
          { connectorId: 'gmail', account: 'a@example.com', grants: 1 },
          { connectorId: 'google-calendar', account: '  ', grants: 1 },
        ],
        0,
      ),
    ).toBe(5);
  });

  it('ignores grants for connectors that do not sign in with Google', () => {
    expect(
      countGoogleAccounts(
        [
          { connectorId: 'outlook', account: 'a@example.com', grants: 1 },
          { connectorId: 'notion', account: null, grants: 4 },
          { connectorId: 'gmail', account: 'b@example.com', grants: 1 },
        ],
        0,
      ),
    ).toBe(1);
  });

  it('reserves a slot for each person part way through a Google consent', () => {
    expect(countGoogleAccounts([{ connectorId: 'gmail', account: 'a@x.test', grants: 1 }], 2)).toBe(
      3,
    );
  });
});

describe('readGoogleAccountGateConfig', () => {
  it('is on with the default limit when nothing is set', () => {
    expect(readGoogleAccountGateConfig({})).toEqual({
      enabled: true,
      limit: DEFAULT_GOOGLE_NEW_ACCOUNT_LIMIT,
      invalid: [],
    });
    expect(DEFAULT_GOOGLE_NEW_ACCOUNT_LIMIT).toBeLessThan(100);
  });

  it('reads the limit, accepting 0 as closed to every new account', () => {
    expect(readGoogleAccountGateConfig({ CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT: '60' }).limit).toBe(
      60,
    );
    expect(readGoogleAccountGateConfig({ CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT: '0' }).limit).toBe(0);
  });

  it('turns off once the app is verified', () => {
    expect(
      readGoogleAccountGateConfig({ CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED: 'true' }).enabled,
    ).toBe(false);
    expect(readGoogleAccountGateConfig({ CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED: '0' }).enabled).toBe(
      true,
    );
  });

  it('keeps the gate on with the default for a value it does not recognise', () => {
    const config = readGoogleAccountGateConfig({
      CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT: '150',
      CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED: 'maybe',
    });
    expect(config).toEqual({
      enabled: true,
      limit: DEFAULT_GOOGLE_NEW_ACCOUNT_LIMIT,
      invalid: ['CONNECTOR_GOOGLE_OAUTH_APP_VERIFIED', 'CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT'],
    });
    expect(readGoogleAccountGateConfig({ CONNECTOR_GOOGLE_NEW_ACCOUNT_LIMIT: '-1' }).limit).toBe(
      DEFAULT_GOOGLE_NEW_ACCOUNT_LIMIT,
    );
  });
});

describe('googleAccountGateState', () => {
  it('reads nothing once the app is verified', async () => {
    const state = await googleAccountGateState({
      userId: 'u',
      config: { enabled: false, limit: 0, invalid: [] },
    });
    expect(state).toBe('open');
    expect(tally).not.toHaveBeenCalled();
    expect(holds).not.toHaveBeenCalled();
  });

  it('is open below the limit and at capacity at it', async () => {
    tally.mockResolvedValueOnce(grants(2));
    expect(await googleAccountGateState({ userId: 'u', config: ON })).toBe('open');
    __resetGoogleAccountGateForTests();
    store.value = null;
    tally.mockResolvedValueOnce(grants(3));
    expect(await googleAccountGateState({ userId: 'u', config: ON })).toBe('at_capacity');
  });

  it('fails closed when the count cannot be read', async () => {
    storeConfigured = false;
    tally.mockRejectedValueOnce(new Error('database down'));
    expect(await googleAccountGateState({ userId: 'u', config: ON })).toBe('unreadable');
  });

  it('lets an account that already holds a live Google grant through without reading the count', async () => {
    expect(await googleAccountGateState({ userId: 'u', holdsGoogleGrant: true, config: ON })).toBe(
      'open',
    );
    expect(tally).not.toHaveBeenCalled();
  });

  it('lets an account that holds a Google grant, or is mid-consent, start one at capacity', async () => {
    tally.mockResolvedValueOnce(grants(5));
    holds.mockResolvedValueOnce(true);
    expect(await googleAccountGateState({ userId: 'u', config: ON })).toBe('open');
    expect(holds).toHaveBeenCalledWith('u', expect.arrayContaining(['gmail']));
  });

  it('lets such an account through even when the count is unreadable', async () => {
    storeConfigured = false;
    tally.mockRejectedValueOnce(new Error('down'));
    holds.mockResolvedValueOnce(true);
    expect(await googleAccountGateState({ userId: 'u', config: ON })).toBe('open');
  });

  it('asks whether a person holds a Google grant once a minute, not on every list', async () => {
    tally.mockResolvedValue(grants(5));
    expect(await googleAccountGateState({ userId: 'u', config: ON })).toBe('at_capacity');
    expect(await googleAccountGateState({ userId: 'u', config: ON })).toBe('at_capacity');
    expect(holds).toHaveBeenCalledTimes(1);
  });

  it('takes the caller at its word when it already read the grants, and queries nothing', async () => {
    tally.mockResolvedValue(grants(5));
    expect(await googleAccountGateState({ userId: 'u', holdsGoogleGrant: false, config: ON })).toBe(
      'at_capacity',
    );
    expect(holds).not.toHaveBeenCalled();
  });

  it('treats an unreadable history as none', async () => {
    tally.mockResolvedValueOnce(grants(5));
    holds.mockRejectedValueOnce(new Error('down'));
    expect(await googleAccountGateState({ userId: 'u', config: ON })).toBe('at_capacity');
  });
});

describe('readGoogleAccountCount caching', () => {
  it('reads the database once, then serves the shared store and this instance', async () => {
    tally.mockResolvedValue(grants(4));
    let now = 1_000;
    expect(await readGoogleAccountCount(() => now)).toBe(4);
    expect(await readGoogleAccountCount(() => now)).toBe(4);
    expect(tally).toHaveBeenCalledTimes(1);
    expect(store.set).toHaveBeenCalledWith(
      'connectors:google-account-count:v1',
      { count: 4 },
      { ttlSeconds: 45 },
    );

    now += 16_000;
    expect(await readGoogleAccountCount(() => now)).toBe(4);
    expect(tally).toHaveBeenCalledTimes(1);
  });

  it('bounds database reads with the instance memo when no shared store exists', async () => {
    storeConfigured = false;
    tally.mockResolvedValue(grants(1));
    const now = () => 5_000;
    await readGoogleAccountCount(now);
    await readGoogleAccountCount(now);
    expect(tally).toHaveBeenCalledTimes(1);
  });

  it('ignores a malformed cached value and recounts', async () => {
    store.value = { count: 'lots' };
    tally.mockResolvedValue(grants(2));
    expect(await readGoogleAccountCount()).toBe(2);
  });
});

describe('refusals and the offered list', () => {
  it('refuses a Google connector at capacity with its own code and wording', async () => {
    tally.mockResolvedValue(grants(9));
    const refusal = await googleAccountGateRefusalFor({
      userId: 'u',
      connectorId: 'google-drive',
      config: ON,
    });
    expect(refusal).toEqual({
      code: CONNECTOR_GOOGLE_ACCOUNT_CAP_CODE,
      reason: CONNECTOR_GOOGLE_ACCOUNT_CAP_MESSAGE,
      httpStatus: 403,
    });
    expect(refusal?.reason).not.toBe(CONNECTORS_COMING_SOON_MESSAGE);
  });

  it('answers an unreadable count with a retryable refusal', async () => {
    storeConfigured = false;
    tally.mockRejectedValue(new Error('down'));
    const refusal = await googleAccountGateRefusalFor({
      userId: 'u',
      connectorId: 'gmail',
      config: ON,
    });
    expect(refusal?.code).toBe('connectors_unavailable');
    expect(refusal?.httpStatus).toBe(503);
  });

  it('never reads anything for a connector that does not sign in with Google', async () => {
    expect(
      await googleAccountGateRefusalFor({ userId: 'u', connectorId: 'notion', config: ON }),
    ).toBeNull();
    expect(tally).not.toHaveBeenCalled();
  });

  it('removes only the Google connectors from the offered list at capacity', async () => {
    tally.mockResolvedValue(grants(9));
    const { offered, withheld } = await withheldGoogleConnectors({
      userId: 'u',
      connectorIds: ['notion', 'gmail', 'google-calendar', 'linear'],
      config: ON,
    });
    expect(offered).toEqual(['notion', 'linear']);
    expect([...withheld.keys()]).toEqual(['gmail', 'google-calendar']);
  });

  it('leaves a list with no Google connector untouched and unread', async () => {
    const { offered, withheld } = await withheldGoogleConnectors({
      userId: 'u',
      connectorIds: ['notion'],
      config: ON,
    });
    expect(offered).toEqual(['notion']);
    expect(withheld.size).toBe(0);
    expect(tally).not.toHaveBeenCalled();
  });
});
