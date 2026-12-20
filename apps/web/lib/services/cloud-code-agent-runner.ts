import 'server-only';

import type { E2BExecutor } from '@/lib/e2b/types';
import { confineWorkspacePath, routeExecutionTool } from '@/lib/e2b/execution-tools';
import { logger } from '@/lib/logger';
import type { CloudCodeToolOutcome, CloudCodeToolRunner } from './cloud-code-agent-loop';
import { loggedReason } from './cloud-code-session-service';

const MAX_READ_BYTES = 200_000;
const LIST_FILES_LIMIT = 500;
/**
 * What the transcript shows when the sandbox SDK throws rather than answering.
 * Command output (stdout, stderr, the exit code) is shown as it is; an SDK or
 * transport exception names hosts, sandbox ids and credentials, so it goes to
 * the log only.
 */
const SANDBOX_TOOL_FAILURE = 'The sandbox could not run this tool. Try again in a moment.';

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

export function createCloudCodeToolRunner(
  executor: E2BExecutor,
  workspacePath: string,
  logContext: Readonly<Record<string, unknown>> = {},
): CloudCodeToolRunner {
  const inWorkspace = (relative: string): string =>
    `${workspacePath.replace(/\/+$/, '')}/${relative}`;
  const sandboxFailure = (tool: string, error: unknown): CloudCodeToolOutcome => {
    logger.warn(
      {
        ...logContext,
        tool,
        errorName: error instanceof Error ? error.name : typeof error,
        reason: loggedReason(error instanceof Error ? error.message : String(error)),
      },
      '[code] sandbox tool call threw',
    );
    return { output: SANDBOX_TOOL_FAILURE, isError: true };
  };

  return {
    async readFile(path: string): Promise<CloudCodeToolOutcome> {
      const safe = confineWorkspacePath(path);
      if (!safe) {
        return {
          output: `Refused to read "${path}": paths must be workspace-relative and may not traverse upward.`,
          isError: true,
        };
      }
      if (!executor.readFileBytes) {
        return { output: 'This sandbox cannot read files.', isError: true };
      }
      try {
        const bytes = await executor.readFileBytes(inWorkspace(safe));
        if (!bytes) return { output: `No such file: ${safe}`, isError: true };
        if (bytes.byteLength > MAX_READ_BYTES) {
          return {
            output: `${safe} is ${bytes.byteLength} bytes, larger than the ${MAX_READ_BYTES}-byte read limit. Read a smaller section with a shell command instead.`,
            isError: true,
          };
        }
        return { output: decodeUtf8(bytes), isError: false };
      } catch (error) {
        return sandboxFailure('readFile', error);
      }
    },

    async listFiles(path: string | undefined): Promise<CloudCodeToolOutcome> {
      const relative = path === undefined || path === '' ? '.' : confineWorkspacePath(path);
      if (!relative) {
        return {
          output: `Refused to list "${path}": paths must be workspace-relative and may not traverse upward.`,
          isError: true,
        };
      }
      if (!executor.listFiles) {
        return { output: 'This sandbox cannot list files.', isError: true };
      }
      try {
        // This used to build `ls -A1 ${JSON.stringify(relative)}` and hand it
        // to a real shell. Double quotes do not stop a POSIX shell expanding
        // $(…), backticks or ${…}, and normalizeWorkspacePath screens neither,
        // so a listing path could run commands. The sandbox exposes a
        // structured listing that involves no shell at all.
        const entries = await executor.listFiles(inWorkspace(relative));
        if (entries === null) {
          return { output: `Could not list "${relative}".`, isError: true };
        }
        const output = entries
          .slice(0, LIST_FILES_LIMIT)
          .map((entry) => (entry.isDir ? `${entry.name}/` : entry.name))
          .join('\n');
        return { output: output || '(empty)', isError: false };
      } catch (error) {
        return sandboxFailure('listFiles', error);
      }
    },

    async runCommand(command: string, timeoutMs: number): Promise<CloudCodeToolOutcome> {
      if (!executor.runCommand) {
        return { output: 'This sandbox cannot run commands.', isError: true };
      }
      try {
        const result = await executor.runCommand({
          command,
          cwd: workspacePath,
          timeoutMs,
        });
        const parts: string[] = [];
        if (result.stdout) parts.push(result.stdout);
        if (result.stderr) parts.push(`[stderr]\n${result.stderr}`);
        parts.push(`[exit ${result.exitCode}]`);
        return { output: parts.join('\n'), isError: result.exitCode !== 0 };
      } catch (error) {
        return sandboxFailure('runCommand', error);
      }
    },

    async runSharedExecutionTool(
      name: string,
      args: Record<string, unknown>,
    ): Promise<CloudCodeToolOutcome> {
      const result = await routeExecutionTool(executor, name, args, workspacePath);
      return {
        output: result.ok ? result.output : (result.error ?? 'Tool failed.'),
        isError: !result.ok,
      };
    },
  };
}
