import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { AgentHomeSandbox } from '../agent-home';
import { restartAgentHomeStream, VNC_PASSWORD_LENGTH } from '../agent-home-view';

function sandbox(exitCode = 0) {
  const run = vi.fn(async (_cmd: string, _opts?: { envs?: Record<string, string> }) => ({
    exitCode,
    stdout: '',
    stderr: '',
  }));
  return {
    run,
    sandbox: {
      sandboxId: 'sbx',
      commands: { run },
      getHost: (port: number) => `${port}-sbx.e2b.app`,
    } as unknown as AgentHomeSandbox,
  };
}

describe('the live view credentials', () => {
  it('passes fresh, distinct passwords in the environment, never on the command line', async () => {
    const { sandbox: box, run } = sandbox();
    const first = await restartAgentHomeStream(box, 'agent');
    const second = await restartAgentHomeStream(box, 'agent');

    for (const call of run.mock.calls) {
      expect(call[0]).toBe('/usr/local/sbin/agi-stream-up');
      const envs = call[1]!.envs!;
      expect(envs['AGI_VNC_FULL']).toHaveLength(VNC_PASSWORD_LENGTH);
      expect(envs['AGI_VNC_VIEW']).toHaveLength(VNC_PASSWORD_LENGTH);
      expect(envs['AGI_VNC_FULL']).not.toBe(envs['AGI_VNC_VIEW']);
    }
    expect(run.mock.calls[0]![1]!.envs!['AGI_VNC_FULL']).not.toBe(
      run.mock.calls[1]![1]!.envs!['AGI_VNC_FULL'],
    );
    expect(first.ok && second.ok).toBe(true);
  });

  it('gives the agent holder only the view-only password, and the person the full one', async () => {
    const { sandbox: box, run } = sandbox();
    const watching = await restartAgentHomeStream(box, 'agent');
    const holding = await restartAgentHomeStream(box, 'person');
    if (!watching.ok || !holding.ok) throw new Error('stream did not start');

    expect(watching.stream).toMatchObject({ viewOnly: true });
    expect(watching.stream.password).toBe(run.mock.calls[0]![1]!.envs!['AGI_VNC_VIEW']);
    expect(holding.stream).toMatchObject({ viewOnly: false });
    expect(holding.stream.password).toBe(run.mock.calls[1]![1]!.envs!['AGI_VNC_FULL']);
    expect(watching.stream.websocketUrl).toBe('wss://6080-sbx.e2b.app/websockify');
    expect(watching.stream.websocketUrl).not.toContain(watching.stream.password);
  });

  it('reports a stream that did not start', async () => {
    const { sandbox: box } = sandbox(1);
    expect((await restartAgentHomeStream(box, 'agent')).ok).toBe(false);
  });

  it('is the only code that sets the stream passwords, and none is written into the code', () => {
    const webRoot = resolve(__dirname, '../../..');
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === '.next' || name.startsWith('.')) continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(ts|tsx|mjs|js)$/.test(name) && !path.includes('__tests__')) {
          const text = readFileSync(path, 'utf8');
          if (/AGI_VNC_(FULL|VIEW)\s*[:=]\s*['"`]/.test(text)) hits.push(path);
        }
      }
    };
    for (const dir of ['lib', 'app', 'scripts']) walk(join(webRoot, dir));
    expect(hits).toEqual([]);
  });
});
