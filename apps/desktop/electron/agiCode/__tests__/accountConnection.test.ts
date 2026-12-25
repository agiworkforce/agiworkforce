import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
import { openAccountConnection } from '../../runtime/accountConnection';
import { reconcileDeveloperAccount } from '../../runtime/developerAccountSync';

/** Speaks the account half of the CLI protocol for one account, `args[0]`, or signed out. */
const CLI = `
let email = process.argv[1] || null;
let buffer = '';
const calls = [];
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  for (let at = buffer.indexOf('\\n'); at >= 0; at = buffer.indexOf('\\n')) {
    const { id, method } = JSON.parse(buffer.slice(0, at));
    buffer = buffer.slice(at + 1);
    calls.push(method);
    let result = {};
    if (method === 'account/status') result = { signedIn: email !== null, email, calls };
    if (method === 'account/logout') email = null;
    if (method === 'account/login') result = { loginId: 'one', userCode: 'ABCD-1234' };
    if (method === 'account/login/wait') { email = 'me@example.com'; result = { outcome: 'completed' }; }
    if (method === 'fails') { console.log(JSON.stringify({ id, error: { message: 'No.' } })); continue; }
    if (method === 'ends') process.exit(0);
    console.log(JSON.stringify({ id, result }));
  }
});`;

function connect(email = '') {
  const start = vi.fn(
    (_args: readonly string[]) =>
      spawn(process.execPath, ['-e', CLI, email]) as ChildProcessWithoutNullStreams,
  );
  const connection = openAccountConnection({ name: 'test', title: 'Test' }, 1, start);
  return { connection, start };
}

const bridge = (email: string | null) => ({
  readShellIdentity: () => Promise.resolve({ signedIn: email !== null, email }),
  approveDeviceCode: vi.fn(() => Promise.resolve()),
});

describe('signing the CLI in for AGI Code', () => {
  it('opens an account-only process, which cannot open a folder', async () => {
    const { connection, start } = connect();
    await connection.call('account/status', {});
    expect(start.mock.calls[0]?.[0]).toEqual(['app-server', '--account-only']);
    connection.close();
  });

  it.each([
    ['signed out', '', 'signed-in'],
    ['on the right account', 'me@example.com', 'unchanged'],
    ['on another account', 'someone@example.com', 'signed-in'],
  ])('settles a CLI that is %s', async (_name, before, outcome) => {
    const { connection } = connect(before);
    const shell = bridge('me@example.com');
    expect(await reconcileDeveloperAccount(connection.call, shell, true)).toBe(outcome);
    expect(await connection.call('account/status', {})).toMatchObject({ email: 'me@example.com' });
    expect(shell.approveDeviceCode).toHaveBeenCalledTimes(outcome === 'unchanged' ? 0 : 1);
    connection.close();
  });

  it('leaves an account the person signed in to in a terminal alone when this app signs out', async () => {
    const { connection } = connect('me@example.com');
    expect(await reconcileDeveloperAccount(connection.call, bridge(null), false)).toBe('unchanged');
    connection.close();
  });

  it('passes on a refusal and does not wait on a process that ended', async () => {
    const { connection } = connect();
    await expect(connection.call('fails', {})).rejects.toThrow('No.');
    await expect(connection.call('ends', {})).rejects.toThrow('stopped before it answered');
    await expect(connection.call('account/status', {})).rejects.toThrow('stopped');
  });
});
