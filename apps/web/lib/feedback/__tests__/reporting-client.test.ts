import { FEEDBACK_PATH, FeedbackClientSchema } from '@agiworkforce/cloud-contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FEEDBACK_ENDPOINT } from '../post';
import { componentAt, describeReportingClient } from '../reporting-client';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  Reflect.deleteProperty(window, 'agiHost');
});

function installShell(invokeRuntime: () => Promise<unknown>): void {
  Object.defineProperty(window, 'agiHost', {
    configurable: true,
    value: { shell: 'electron', platform: 'win32', appVersion: '1.4.0', invokeRuntime },
  });
}

describe('what a report says it comes from', () => {
  it('names the web build in a browser', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', 'web-3e54a1b2c3d4');
    await expect(describeReportingClient()).resolves.toMatchObject({
      source: 'web',
      platform: 'web',
      version: 'web-3e54a1b2c3d4',
      client: { appVersion: 'web-3e54a1b2c3d4' },
    });
  });

  it('claims no version when the build has none', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '');
    const origin = await describeReportingClient();
    expect(origin.version).toBe('unknown');
    expect(origin.client).not.toHaveProperty('appVersion');
  });

  it('names the desktop app and the web build it shows', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', 'web-3e54a1b2c3d4');
    installShell(async () => ({
      ok: true,
      value: {
        platform: 'win32',
        osVersion: '10.0.26200',
        architecture: 'x64',
        appVersion: '1.4.0',
      },
    }));
    const origin = await describeReportingClient();
    expect(origin).toMatchObject({
      source: 'desktop',
      platform: 'windows',
      version: '1.4.0',
      client: {
        appVersion: '1.4.0',
        appBuild: 'web-3e54a1b2c3d4',
        os: 'windows',
        osVersion: '10.0.26200',
        arch: 'x64',
        shell: 'electron',
      },
    });
    expect(FeedbackClientSchema.safeParse(origin.client).success).toBe(true);
  });

  it('does not wait for a shell that never answers', async () => {
    installShell(() => new Promise(() => undefined));
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 });
    await expect(describeReportingClient()).resolves.toMatchObject({
      source: 'desktop',
      version: '1.4.0',
      client: { os: 'windows', shell: 'electron' },
    });
  });

  it('names the part of the product and never an id or a token in the address', () => {
    expect(componentAt('/chat')).toBe('chat');
    expect(componentAt('/settings/billing')).toBe('settings.billing');
    expect(componentAt('/chat/live-artifacts')).toBe('chat.live-artifacts');
    expect(componentAt('/chat/01a26f76-53ca-7000-91e4-dc96a868fb07')).toBe('chat');
    expect(componentAt('/share/Zk3-9fQw')).toBe('share');
    expect(componentAt('/')).toBeUndefined();
  });

  it('posts to the address the contract names', () => {
    expect(FEEDBACK_ENDPOINT).toBe(FEEDBACK_PATH);
  });
});
