import { spawn } from 'node:child_process';
import { lstat, mkdir, open, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { CommandExecutionResult, E2BExecutor } from '@/lib/e2b/types';

/**
 * A sandbox played by this machine for Code Mode tests: sandbox paths map under
 * `root`, the runner runs in a real shell with a real Node, and reads keep the
 * runtime's contract (a regular file only, never past the cap). `dispose`
 * kills every process started under `root`, as killing a sandbox does.
 */
export function localSandbox(root: string, commands: string[] = []): E2BExecutor {
  const local = (path: string) => join(root, path);
  return {
    runCode: async () => ({ ok: true, output: '' }),
    createFolder: async () => ({ ok: true, output: '' }),
    pause: async () => undefined,
    async dispose() {
      await new Promise<void>((resolve) => {
        const kill = spawn('pkill', ['-f', root]);
        kill.on('close', () => resolve());
        kill.on('error', () => resolve());
      });
    },
    async writeFile({ path, content }) {
      await mkdir(dirname(local(path)), { recursive: true });
      await writeFile(local(path), content);
      return { ok: true, output: '' };
    },
    async listFiles(path) {
      try {
        const names = await readdir(local(path));
        return Promise.all(
          names.map(async (name) => ({
            path: `${path}/${name}`,
            name,
            isDir: false,
            byteSize: (await lstat(local(`${path}/${name}`)).catch(() => ({ size: 0 }))).size,
          })),
        );
      } catch {
        return null;
      }
    },
    async readFileBounded(path, { maxBytes, signal }) {
      try {
        if (!(await lstat(local(path))).isFile()) return { ok: false, reason: 'not_regular' };
        const handle = await open(local(path), 'r');
        try {
          const buffer = Buffer.alloc(maxBytes + 1);
          const { bytesRead } = await handle.read(buffer, 0, maxBytes + 1, 0);
          if (bytesRead > maxBytes) return { ok: false, reason: 'too_large' };
          return { ok: true, bytes: new Uint8Array(buffer.subarray(0, bytesRead)) };
        } finally {
          await handle.close();
        }
      } catch {
        return { ok: false, reason: signal.aborted ? 'stopped' : 'missing' };
      }
    },
    runCommand({ command, signal }) {
      commands.push(command);
      const rooted = command.replaceAll('/tmp/agi-tool-script-', `${root}/tmp/agi-tool-script-`);
      return new Promise<CommandExecutionResult>((resolve) => {
        const child = spawn('bash', ['-c', rooted], signal ? { signal } : {});
        let stderr = '';
        child.stderr.on('data', (chunk: Buffer) => {
          stderr += chunk.toString();
        });
        const done = (exitCode: number) =>
          resolve({ ok: exitCode === 0, output: '', stdout: '', stderr, exitCode });
        child.on('error', () => done(1));
        child.on('close', (code) => done(code ?? 1));
      });
    },
  };
}
