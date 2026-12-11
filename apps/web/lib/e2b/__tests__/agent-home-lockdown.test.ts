import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import {
  AGENT_HOME_CHROME_POLICY,
  agentHomeAddressDenied,
  agentHomeChromePolicy,
  agentHomeUpScript,
  applyAgentHomeLockdown,
  parseLockdownChecks,
} from '../agent-home-lockdown';

type LoggerModule = typeof import('@/lib/logger');

const ALL_OK = [
  'x_owned_by_root',
  'x_access_control',
  'x_refuses_agent',
  'x_admits_browser',
  'x_listener_is_xvfb',
  'egress_rules',
  'egress_refuses_agent',
  'su_not_setuid',
  'browser_profile_private',
  'browser_under_probe',
  'no_agent_session',
  'system_paths_not_world_writable',
]
  .map((name) => `AGI_CHECK ${name} ok`)
  .join('\n');

describe('the agent home lockdown', () => {
  it('passes only when every check reports ok', () => {
    expect(parseLockdownChecks(ALL_OK)).toEqual({ ok: true, failed: [] });
    expect(
      parseLockdownChecks(ALL_OK.replace('egress_refuses_agent ok', 'egress_refuses_agent fail')),
    ).toEqual({ ok: false, failed: ['egress_refuses_agent'] });
  });

  it('fails a check the script never reported, so a truncated run is not a pass', () => {
    const truncated = ALL_OK.split('\n').slice(0, 3).join('\n');
    expect(parseLockdownChecks(truncated).ok).toBe(false);
    expect(parseLockdownChecks('').failed).toContain('x_refuses_agent');
  });

  it('denies the metadata address, loopback, private and link-local ranges, and lets the open web through', () => {
    for (const denied of [
      '169.254.169.254',
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.1.1',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '[::1]',
      'fe80::1',
      'fd00::1',
      '::ffff:127.0.0.1',
    ]) {
      expect(agentHomeAddressDenied(denied), denied).toBe(true);
    }
    for (const allowed of ['93.184.215.14', '8.8.8.8', '2606:4700::6810:84e5']) {
      expect(agentHomeAddressDenied(allowed), allowed).toBe(false);
    }
  });

  it('keys the egress rule on every user but root and locks the display to its cookie', () => {
    const script = agentHomeUpScript();
    expect(script).toContain('nft -f');
    expect(script).toContain('-auth "$XAUTH"');
    expect(script).not.toContain(' -ac ');
    expect(script).toContain('xhost -');
    expect(script).toContain('export PATH=/usr/sbin:/usr/bin:/sbin:/bin');
  });

  it('blocks local hosts, browser internals and the DevTools window in Chrome policy', () => {
    expect(AGENT_HOME_CHROME_POLICY.URLBlocklist).toEqual(
      expect.arrayContaining([
        'file://*',
        'chrome://*',
        'devtools://*',
        'localhost',
        '169.254.169.254',
      ]),
    );
    expect(AGENT_HOME_CHROME_POLICY.PasswordManagerEnabled).toBe(false);
    expect(AGENT_HOME_CHROME_POLICY.AutofillCreditCardEnabled).toBe(false);
  });

  it('refuses the home when the script cannot be run', async () => {
    const sandbox = {
      sandboxId: 'sbx',
      commands: { run: vi.fn(async () => Promise.reject(new Error('exit 1'))) },
      files: { write: vi.fn(async () => undefined) },
    };
    expect(await applyAgentHomeLockdown(sandbox as never)).toEqual({
      ok: false,
      failed: ['lockdown_not_applied'],
    });
  });
});

describe("the workspace's site rules in the home's browser", () => {
  const BASE_BLOCKS = AGENT_HOME_CHROME_POLICY.URLBlocklist;

  it('a denied site under an allowed parent stays blocked', () => {
    const policy = agentHomeChromePolicy({
      allow: ['example.com', 'docs.example.com', 'files.example.com'],
      deny: ['files.example.com'],
    });
    expect(policy.URLBlocklist).toEqual([...BASE_BLOCKS, '*', 'files.example.com']);
    expect(policy.URLAllowlist).toEqual([
      ...AGENT_HOME_CHROME_POLICY.URLAllowlist,
      'example.com',
      'docs.example.com',
    ]);
  });

  it('blocks only the denied sites when there is no allow list', () => {
    const policy = agentHomeChromePolicy({ allow: [], deny: ['blocked.example'] });
    expect(policy.URLBlocklist).toEqual([...BASE_BLOCKS, 'blocked.example']);
    expect(policy.URLAllowlist).toEqual(AGENT_HOME_CHROME_POLICY.URLAllowlist);
    expect(policy.PasswordManagerEnabled).toBe(false);
  });

  it('never lets an allow entry reopen a local host or address, and blocks everything when none survives', () => {
    const policy = agentHomeChromePolicy({
      allow: ['localhost', '127.0.0.1', '10.0.0.5', 'not a domain'],
      deny: [],
    });
    expect(policy.URLBlocklist).toContain('*');
    expect(policy.URLAllowlist).toEqual(AGENT_HOME_CHROME_POLICY.URLAllowlist);
  });

  it('leaves the base policy alone without rules', () => {
    expect(agentHomeChromePolicy(null)).toEqual(AGENT_HOME_CHROME_POLICY);
  });
});

describe('applying the site rules on a wake', () => {
  function sandbox(appliedRules: string | null) {
    const written = new Map<string, string>();
    const run = vi.fn(async (cmd: string) => {
      if (cmd.includes('site-rules.json; else echo null')) {
        return { exitCode: 0, stdout: appliedRules ?? 'null', stderr: '' };
      }
      return { exitCode: 0, stdout: ALL_OK, stderr: '' };
    });
    return {
      written,
      run,
      home: {
        sandboxId: 'sbx',
        commands: { run },
        files: {
          write: vi.fn(async (path: string, data: string) => {
            written.set(path, data);
          }),
        },
      },
    };
  }
  const policyOf = (written: Map<string, string>) =>
    JSON.parse(
      [...written.entries()].find(([path]) => path.endsWith('agi-agent-home.json'))![1],
    ) as { URLBlocklist: string[]; URLAllowlist: string[] };

  it("writes the turn's rules into Chrome's policy and keeps them for a wake that does not know them", async () => {
    const first = sandbox(null);
    const rules = { allow: ['allowed.example'], deny: ['blocked.allowed.example'] };
    expect((await applyAgentHomeLockdown(first.home as never, rules)).ok).toBe(true);
    expect(policyOf(first.written).URLBlocklist).toEqual(
      expect.arrayContaining(['*', 'blocked.allowed.example']),
    );
    const kept = [...first.written.entries()].find(([path]) =>
      path.endsWith('site-rules.json'),
    )![1];
    expect(JSON.parse(kept)).toEqual(rules);

    const later = sandbox(kept);
    expect((await applyAgentHomeLockdown(later.home as never)).ok).toBe(true);
    expect(policyOf(later.written)).toEqual(policyOf(first.written));
  });

  it('lifts the rules when a turn without any wakes the home', async () => {
    const home = sandbox(JSON.stringify({ allow: ['allowed.example'], deny: [] }));
    expect((await applyAgentHomeLockdown(home.home as never, null)).ok).toBe(true);
    expect(policyOf(home.written).URLBlocklist).not.toContain('*');
  });

  it('refuses the home when the rules it holds cannot be read', async () => {
    const home = sandbox('{"allow": "everything"}');
    expect(await applyAgentHomeLockdown(home.home as never)).toEqual({
      ok: false,
      failed: ['lockdown_not_applied'],
    });
  });
});
