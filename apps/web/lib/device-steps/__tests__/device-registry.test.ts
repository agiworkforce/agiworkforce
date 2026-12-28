import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { DesktopHostDeclaration } from '@agiworkforce/local-runtime-contract';
import {
  DEVICE_STEP_TOOLS,
  deviceStepCapability,
  deviceStepScope,
} from '@agiworkforce/local-runtime-contract';
import { IdentityRequestRejectedError, type IdentitySession } from '@agiworkforce/identity';
import {
  STEP_CAPABILITY_ADVERTISEMENTS,
  clearDeviceForSteps,
  identitySessionCheck,
  pairedDevicesSignedIn,
  readRegisteredDevice,
  stopRemoteWorkOnDevice,
  type RegisteredDevice,
} from '../device-registry';

const NOW = Date.parse('2026-09-18T12:00:00.000Z');
const INSTALL_ID = 'install-abcdefgh';
const DEVICE_ID = '0190a000-0000-7000-8000-0000000000aa';

function declaration(
  capabilities: DesktopHostDeclaration['capabilities'] = ['computer.use'],
): DesktopHostDeclaration {
  return {
    deviceId: INSTALL_ID,
    deviceName: 'Work MacBook',
    platform: 'darwin',
    appVersion: '1.4.0',
    capabilities,
    roots: [{ id: 'root-1', name: 'Documents', path: '/Users/a/Documents' }],
  };
}

function registration(overrides: Partial<RegisteredDevice> = {}): RegisteredDevice {
  return {
    id: '0190a000-0000-7000-8000-0000000000aa',
    surface: 'desktop',
    name: 'Work MacBook',
    lastSeenAt: new Date(NOW).toISOString(),
    presence: 'online',
    remoteEnabled: true,
    capabilities: {
      browser: true,
      computerUse: true,
      localModels: false,
      localMcp: false,
      remoteControl: true,
    },
    authenticated: true,
    ...overrides,
  };
}

function database(rows: unknown[] | Error): DatabaseAdapter {
  return {
    query: vi.fn(async () => {
      if (rows instanceof Error) throw rows;
      return rows;
    }),
    execute: vi.fn(),
    transaction: vi.fn(),
    withUser: vi.fn(),
    dispose: vi.fn(),
  } as unknown as DatabaseAdapter;
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    device_id: '0190a000-0000-7000-8000-0000000000aa',
    surface: 'desktop',
    name: 'Work MacBook',
    last_seen_at: new Date(NOW - 60_000).toISOString(),
    remote_enabled: true,
    browser_available: true,
    computer_use_available: true,
    local_models_available: false,
    local_mcp_available: false,
    credential_family_id: 'family-1',
    identity_session_id: null,
    live_credential: true,
    ...overrides,
  };
}

describe('reading a device out of the registry', () => {
  it('derives presence and capabilities from the registered row', async () => {
    const db = database([row()]);
    const device = await readRegisteredDevice(db, {
      userId: 'user-1',
      surface: 'desktop',
      installId: INSTALL_ID,
      now: NOW,
    });

    expect(device).toMatchObject({
      id: '0190a000-0000-7000-8000-0000000000aa',
      presence: 'online',
      remoteEnabled: true,
      authenticated: true,
    });
    expect(device?.capabilities.computerUse).toBe(true);
    expect(vi.mocked(db.query).mock.calls[0]?.[0]).toContain(
      't.family_id::text = r.credential_family_id',
    );
  });

  it('reads a device whose credential family was revoked as unauthenticated', async () => {
    const device = await readRegisteredDevice(database([row({ live_credential: false })]), {
      userId: 'user-1',
      surface: 'desktop',
      installId: INSTALL_ID,
      now: NOW,
    });

    expect(device?.authenticated).toBe(false);
  });

  it('treats a device with no recorded credential and no session as unauthenticated', async () => {
    const device = await readRegisteredDevice(
      database([row({ credential_family_id: null, live_credential: null })]),
      { userId: 'user-1', surface: 'desktop', installId: INSTALL_ID, now: NOW },
    );

    expect(device?.authenticated).toBe(false);
  });

  it('reports a stale heartbeat as sleeping rather than online', async () => {
    const device = await readRegisteredDevice(
      database([row({ last_seen_at: new Date(NOW - 3 * 60 * 60_000).toISOString() })]),
      { userId: 'user-1', surface: 'desktop', installId: INSTALL_ID, now: NOW },
    );

    expect(device?.presence).toBe('sleeping');
  });

  it('surfaces a missing registry table instead of reading it as no device', async () => {
    const missing = Object.assign(new Error('relation "device_registrations" does not exist'), {
      code: '42P01',
    });

    await expect(
      readRegisteredDevice(database(missing), {
        userId: 'user-1',
        surface: 'desktop',
        installId: INSTALL_ID,
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: '42P01' });
  });

  it('propagates any other database failure rather than reading it as absence', async () => {
    await expect(
      readRegisteredDevice(database(new Error('connection reset')), {
        userId: 'user-1',
        surface: 'desktop',
        installId: INSTALL_ID,
        now: NOW,
      }),
    ).rejects.toThrow(/connection reset/);
  });
});

describe('clearing a device for remote steps', () => {
  it('allows a paired, awake, authenticated device that still offers screen control', () => {
    expect(clearDeviceForSteps(declaration(), registration())).toEqual({
      decision: 'ready',
      deviceId: '0190a000-0000-7000-8000-0000000000aa',
      capabilitySource: 'advertised',
    });
  });

  it('withdraws a declaration naming a device this account never registered', () => {
    const clearance = clearDeviceForSteps(declaration(), null);

    expect(clearance.decision).toBe('withdrawn');
    expect(clearance).toMatchObject({ reason: expect.stringContaining('not a device registered') });
  });

  it('withdraws a device whose credential was revoked', () => {
    expect(
      clearDeviceForSteps(declaration(), registration({ authenticated: false })).decision,
    ).toBe('withdrawn');
  });

  it('withdraws a device the user switched remote work off on', () => {
    expect(
      clearDeviceForSteps(declaration(), registration({ remoteEnabled: false })).decision,
    ).toBe('withdrawn');
  });

  it('clears a device for work asked for on it without remote work switched on', () => {
    const files = declaration(['filesystem.read', 'shell.execute']);
    const device = registration({ remoteEnabled: false });

    expect(clearDeviceForSteps(files, device, 'this_device').decision).toBe('ready');
    expect(
      clearDeviceForSteps(files, { ...device, authenticated: false }, 'this_device').decision,
    ).toBe('withdrawn');
    expect(clearDeviceForSteps(files, null, 'this_device').decision).toBe('withdrawn');
  });

  it('gives a request it could not match to the computer the true reason, not the switch', () => {
    const files = declaration(['filesystem.read']);
    const device = registration({ remoteEnabled: false });

    const unconfirmed = clearDeviceForSteps(files, device, 'unconfirmed');
    expect(unconfirmed).toMatchObject({
      decision: 'withdrawn',
      reason: expect.stringContaining('has not finished signing in'),
    });
    expect(unconfirmed).not.toMatchObject({ reason: expect.stringContaining('remote work') });
    expect(clearDeviceForSteps(files, device, 'remote')).toMatchObject({
      reason: expect.stringContaining('remote work switched off'),
    });
  });

  it('clears a phone for its own calendar steps without remote work switched on', () => {
    const phone = {
      ...declaration(['calendar.read', 'calendar.write']),
      platform: 'ios',
      roots: [],
    };
    const device = registration({
      surface: 'mobile',
      remoteEnabled: false,
      capabilities: {
        browser: false,
        computerUse: false,
        localModels: false,
        localMcp: false,
        remoteControl: false,
      },
    });

    expect(clearDeviceForSteps(phone, device).decision).toBe('ready');
    expect(clearDeviceForSteps(phone, { ...device, presence: 'sleeping' }).decision).toBe('wait');
    expect(clearDeviceForSteps(phone, { ...device, authenticated: false }).decision).toBe(
      'withdrawn',
    );
  });

  it('withdraws a screen step from a device that no longer reports computer use', () => {
    const device = registration({
      capabilities: {
        browser: true,
        computerUse: false,
        localModels: false,
        localMcp: false,
        remoteControl: true,
      },
    });

    expect(clearDeviceForSteps(declaration(), device).decision).toBe('withdrawn');
  });

  it('still allows a file-only declaration on a device that reports no computer use', () => {
    const device = registration({
      capabilities: {
        browser: true,
        computerUse: false,
        localModels: false,
        localMcp: false,
        remoteControl: true,
      },
    });

    expect(clearDeviceForSteps(declaration(['filesystem.read']), device).decision).toBe('ready');
  });

  it('believes the device over the header when it says it has no terminal', () => {
    const device = registration({
      capabilities: {
        browser: true,
        computerUse: true,
        localModels: false,
        localMcp: false,
        remoteControl: true,
        terminal: false,
      },
    });
    const clearance = clearDeviceForSteps(declaration(['shell.execute']), device);

    expect(clearance.decision).toBe('withdrawn');
    expect(clearance).toMatchObject({
      reason: expect.stringContaining('a terminal'),
      capabilitySource: 'advertised',
    });
  });

  it('falls back to the header only where the device advertised nothing, and says so', () => {
    const clearance = clearDeviceForSteps(declaration(['shell.execute']), registration());

    expect(clearance).toEqual({
      decision: 'ready',
      deviceId: DEVICE_ID,
      capabilitySource: 'inferred',
    });
  });

  it('reads an advertised yes as an advertised answer, not a fallback', () => {
    const device = registration({
      capabilities: {
        browser: true,
        computerUse: true,
        localModels: false,
        localMcp: false,
        remoteControl: true,
        terminal: true,
      },
    });

    expect(clearDeviceForSteps(declaration(['shell.execute']), device)).toMatchObject({
      decision: 'ready',
      capabilitySource: 'advertised',
    });
  });

  it('names an advertisement for every permission a desktop step can require', () => {
    const required = [
      ...new Set(
        DEVICE_STEP_TOOLS.filter((tool) => deviceStepScope(tool) !== 'phone').map((tool) =>
          deviceStepCapability(tool),
        ),
      ),
    ];
    const unmapped = required.filter(
      (capability) => STEP_CAPABILITY_ADVERTISEMENTS[capability] === undefined,
    );

    expect(required.length).toBeGreaterThan(0);
    expect(unmapped).toEqual([]);
  });

  it('waits rather than withdrawing when the paired device is merely asleep', () => {
    const clearance = clearDeviceForSteps(declaration(), registration({ presence: 'sleeping' }));

    expect(clearance.decision).toBe('wait');
    expect(clearance).toMatchObject({ retryInMs: expect.any(Number) });
  });

  it('waits on an offline device too, because it can still report back in', () => {
    expect(clearDeviceForSteps(declaration(), registration({ presence: 'offline' })).decision).toBe(
      'wait',
    );
  });
});

describe('reaching a device on any surface it registered from', () => {
  it('matches on the install id alone when no surface is named', async () => {
    const db = database([row({ surface: 'vscode' })]);

    const device = await readRegisteredDevice(db, {
      userId: 'user-1',
      installId: INSTALL_ID,
      now: NOW,
    });

    expect(device?.surface).toBe('vscode');
    expect(vi.mocked(db.query).mock.calls[0]?.[1]).toEqual(['user-1', null, INSTALL_ID]);
  });

  it('still narrows to one surface when the caller names one', async () => {
    const db = database([row()]);

    await readRegisteredDevice(db, {
      userId: 'user-1',
      surface: 'cli',
      installId: INSTALL_ID,
      now: NOW,
    });

    expect(vi.mocked(db.query).mock.calls[0]?.[1]).toEqual(['user-1', 'cli', INSTALL_ID]);
  });
});

describe('stopping remote work on one device', () => {
  function stoppable(affected: number | Error): DatabaseAdapter {
    return {
      query: vi.fn(),
      execute: vi.fn(async () => {
        if (affected instanceof Error) throw affected;
        return affected;
      }),
      transaction: vi.fn(),
      withUser: vi.fn(),
      dispose: vi.fn(),
    } as unknown as DatabaseAdapter;
  }

  it('withdraws the device from remote work without touching its credential', async () => {
    const db = stoppable(1);

    await expect(
      stopRemoteWorkOnDevice(db, { userId: 'user-1', deviceId: DEVICE_ID }),
    ).resolves.toBe(true);

    const [sql, params] = vi.mocked(db.execute).mock.calls[0]!;
    expect(sql).toContain('remote_enabled = false');
    expect(sql).not.toMatch(/device_refresh_tokens|delete/i);
    expect(params).toEqual([DEVICE_ID, 'user-1']);
  });

  it('reports no change for a device that had already stopped', async () => {
    await expect(
      stopRemoteWorkOnDevice(stoppable(0), { userId: 'user-1', deviceId: DEVICE_ID }),
    ).resolves.toBe(false);
  });

  it('surfaces a missing registry table instead of reporting the device already stopped', async () => {
    const missing = Object.assign(new Error('relation "device_registrations" does not exist'), {
      code: '42P01',
    });

    await expect(
      stopRemoteWorkOnDevice(stoppable(missing), { userId: 'user-1', deviceId: DEVICE_ID }),
    ).rejects.toMatchObject({ code: '42P01' });
  });

  it('withdraws a device the next clearance reads, so a run asked for elsewhere loses its tools', () => {
    const stopped = registration({ remoteEnabled: false });
    expect(clearDeviceForSteps(declaration(), stopped, 'remote')).toMatchObject({
      decision: 'withdrawn',
    });
  });

  it('leaves a run started in the window of the device itself running', () => {
    const stopped = registration({ remoteEnabled: false });
    expect(clearDeviceForSteps(declaration(), stopped, 'this_device')).toMatchObject({
      decision: 'ready',
    });
  });
});

describe('carrying an unlink to the signaling relay', () => {
  it('queues the relay revoke for retry when the relay cannot be reached', async () => {
    vi.resetModules();
    const enqueueJob = vi.fn(async () => ({ id: 'job-1', status: 'queued', created: true }));
    vi.doMock('@/lib/jobs/job-service', () => ({ enqueueJob }));
    vi.stubEnv('SIGNALING_HTTP_URL', 'https://relay.test');
    vi.stubEnv('SIGNALING_INTERNAL_SECRET', 'secret');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('relay down');
      }),
    );
    const { propagateDeviceRevocation } = await import('../device-registry');
    const db = { query: vi.fn(async () => []), execute: vi.fn(async () => 1) };

    const delivery = await propagateDeviceRevocation(db as unknown as DatabaseAdapter, {
      userId: 'user-1',
      deviceId: DEVICE_ID,
      reason: 'unlinked',
    });

    expect(delivery.signalingReachable).toBe(false);
    expect(enqueueJob).toHaveBeenCalledWith(
      db,
      expect.objectContaining({
        kind: 'webhooks.signaling-device-revoke',
        userId: 'user-1',
        payload: expect.objectContaining({ deviceId: DEVICE_ID, reason: 'unlinked' }),
        idempotencyKey: expect.stringMatching(/^device-revoke:.+:unlinked:\d{4}-/),
      }),
    );
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.doUnmock('@/lib/jobs/job-service');
  });
});

describe('a queued relay revoke that outlived its device', () => {
  it('is stale once remote work is back on, or an unlinked device reports in again', async () => {
    const { revocationIsStale } = await import('../device-registry');
    const at = '2026-09-29T10:00:00.000Z';
    expect(revocationIsStale('unlinked', at, null)).toBe(false);
    expect(revocationIsStale('unlinked', at, { remote_enabled: true, last_seen_at: null })).toBe(
      true,
    );
    expect(
      revocationIsStale('unlinked', at, {
        remote_enabled: false,
        last_seen_at: '2026-09-29T10:05:00.000Z',
      }),
    ).toBe(true);
    expect(
      revocationIsStale('remote_work_stopped', at, {
        remote_enabled: false,
        last_seen_at: '2026-09-29T10:05:00.000Z',
      }),
    ).toBe(false);
  });
});

describe('a phone that proves its sign-in only with an identity session', () => {
  const USER = 'user_phone_owner';
  const PHONE = '0190a000-0000-7000-8000-0000000000bb';
  const DESKTOP = '0190a000-0000-7000-8000-0000000000aa';

  function session(overrides: Partial<IdentitySession> = {}): IdentitySession {
    return {
      id: 'sess_phone',
      userId: USER,
      status: 'active',
      createdAt: null,
      lastActiveAt: null,
      expireAt: null,
      latestActivity: null,
      ...overrides,
    };
  }

  function provider(answer: IdentitySession | null | Error) {
    return {
      name: 'clerk',
      getSession: vi.fn(async (_sessionId: string) => {
        if (answer instanceof Error) throw answer;
        return answer;
      }),
    };
  }

  const phoneRow = {
    device_id: PHONE,
    credential_family_id: null,
    identity_session_id: 'sess_phone',
    live_credential: null,
  };
  const desktopRow = {
    device_id: DESKTOP,
    credential_family_id: 'family-1',
    identity_session_id: null,
    live_credential: true,
  };

  it('a session-only device whose session was revoked ends its pairing', async () => {
    const identity = provider(session({ status: 'revoked' }));

    expect(
      await pairedDevicesSignedIn(
        database([desktopRow, phoneRow]),
        USER,
        [DESKTOP, PHONE],
        identitySessionCheck(identity),
      ),
    ).toBe(false);
    expect(identity.getSession).toHaveBeenCalledWith('sess_phone');
  });

  it("keeps a pairing whose phone session is still live and this account's", async () => {
    expect(
      await pairedDevicesSignedIn(
        database([desktopRow, phoneRow]),
        USER,
        [DESKTOP, PHONE],
        identitySessionCheck(provider(session())),
      ),
    ).toBe(true);
  });

  it('ends a pairing whose phone session is gone or belongs to another account', async () => {
    for (const answer of [null, session({ userId: 'user_someone_else' })]) {
      expect(
        await pairedDevicesSignedIn(
          database([phoneRow]),
          USER,
          [PHONE],
          identitySessionCheck(provider(answer)),
        ),
      ).toBe(false);
    }
  });

  it('takes a session the provider no longer holds for an ended one, and no other rejection', async () => {
    const gone = new IdentityRequestRejectedError('Session not found', 'resource_not_found', true);
    expect(await identitySessionCheck(provider(gone))(USER, 'sess_phone')).toBe(false);

    const refused = new IdentityRequestRejectedError('Not allowed', 'authorization_invalid');
    await expect(identitySessionCheck(provider(refused))(USER, 'sess_phone')).rejects.toBe(refused);
  });

  it('an unreadable provider leaves the answer unknown rather than signed in or out', async () => {
    await expect(
      pairedDevicesSignedIn(
        database([phoneRow]),
        USER,
        [PHONE],
        identitySessionCheck(provider(new Error('provider unreachable'))),
      ),
    ).rejects.toThrow(/provider unreachable/);
  });

  it('ends a pairing when one session is revoked even if another cannot be read', async () => {
    const identity = {
      name: 'clerk',
      getSession: vi.fn(async (sessionId: string) => {
        if (sessionId === 'sess_desktop') throw new Error('provider timed out');
        return session({ status: 'revoked' });
      }),
    };
    const sessionDesktop = {
      ...desktopRow,
      credential_family_id: null,
      live_credential: null,
      identity_session_id: 'sess_desktop',
    };

    expect(
      await pairedDevicesSignedIn(
        database([sessionDesktop, phoneRow]),
        USER,
        [DESKTOP, PHONE],
        identitySessionCheck(identity),
      ),
    ).toBe(false);
  });

  it('settles a pairing the rows already ended without asking the provider', async () => {
    const identity = provider(new Error('provider unreachable'));
    const revokedDesktop = { ...desktopRow, live_credential: false };

    expect(
      await pairedDevicesSignedIn(
        database([revokedDesktop, phoneRow]),
        USER,
        [PHONE, DESKTOP],
        identitySessionCheck(identity),
      ),
    ).toBe(false);
    expect(await pairedDevicesSignedIn(database([phoneRow]), USER, [PHONE, DESKTOP])).toBe(false);
    expect(identity.getSession).not.toHaveBeenCalled();
  });

  it('asks the provider once per session however often one check is asked', async () => {
    const identity = provider(session());
    const check = identitySessionCheck(identity);

    await Promise.all([
      pairedDevicesSignedIn(database([phoneRow]), USER, [PHONE], check),
      pairedDevicesSignedIn(database([phoneRow]), USER, [PHONE], check),
    ]);

    expect(identity.getSession).toHaveBeenCalledTimes(1);
  });

  it('refuses to compare sessions from a provider whose subject is not the stored user id', async () => {
    const identity = { ...provider(session()), name: 'another-provider' };

    expect(await identitySessionCheck(identity)(USER, 'sess_phone')).toBe(false);
    expect(identity.getSession).not.toHaveBeenCalled();
  });

  it('reads a registered phone whose session was revoked as unauthenticated', async () => {
    const device = await readRegisteredDevice(
      database([
        row({
          surface: 'mobile',
          credential_family_id: null,
          live_credential: null,
          identity_session_id: 'sess_phone',
        }),
      ]),
      { userId: USER, installId: INSTALL_ID, now: NOW },
      identitySessionCheck(provider(session({ status: 'ended' }))),
    );

    expect(device?.authenticated).toBe(false);
    expect(clearDeviceForSteps(declaration(), device).decision).toBe('withdrawn');
  });
});
