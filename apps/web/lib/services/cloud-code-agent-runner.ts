import 'server-only';

import type { E2BExecutor, ExecutionResult, SandboxFileEntry } from '@/lib/e2b/types';
import { confineWorkspacePath, routeExecutionTool } from '@/lib/e2b/execution-tools';
import {
  SANDBOX_ENDED_MESSAGE,
  SandboxEndedError,
  workspaceFileOutcome,
} from '@/lib/e2b/sandbox-gone-guard';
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
/**
 * What the Code agent gets in place of the chat's ended-sandbox sentence, which
 * promises a fresh sandbox on the next message. A Code session's environment
 * holds its checkout and is not replaced, so the agent is told the session
 * cannot go on.
 */
export const CODE_SANDBOX_ENDED_RESULT =
  'The environment this Code session runs in has ended and its files are gone, so no more tools can run. Do not retry this tool. Tell the user this session cannot continue and that starting a new session lets them keep working.';

/** The runtime answers a step on an ended sandbox with the chat's fixed sentence. */
function endedSandboxAnswer(result: Pick<ExecutionResult, 'error' | 'unavailable'>): boolean {
  return result.unavailable === true && result.error === SANDBOX_ENDED_MESSAGE;
}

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
    const output =
      error instanceof SandboxEndedError ? CODE_SANDBOX_ENDED_RESULT : SANDBOX_TOOL_FAILURE;
    return { output, isError: true };
  };
  // The runtime has already logged the failure with the sandbox and scope ids
  // and reduced it to a fixed sentence, which is all the transcript gets.
  const failedRead = (failure: ExecutionResult): CloudCodeToolOutcome => ({
    output: endedSandboxAnswer(failure)
      ? CODE_SANDBOX_ENDED_RESULT
      : failure.error || SANDBOX_TOOL_FAILURE,
    isError: true,
  });

  return {
    async readFile(path: string): Promise<CloudCodeToolOutcome> {
      const safe = confineWorkspacePath(path);
      if (!safe) {
        return {
          output: `Refused to read "${path}": paths must be workspace-relative and may not traverse upward.`,
          isError: true,
        };
      }
      try {
        const read = await workspaceFileOutcome(executor, inWorkspace(safe));
        if (!read) return { output: 'This sandbox cannot read files.', isError: true };
        if (read.status === 'failed') return failedRead(read.failure);
        if (read.status === 'missing') return { output: `No such file: ${safe}`, isError: true };
        const bytes = read.value;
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
      try {
        // This used to build `ls -A1 ${JSON.stringify(relative)}` and hand it
        // to a real shell. Double quotes do not stop a POSIX shell expanding
        // $(…), backticks or ${…}, and normalizeWorkspacePath screens neither,
        // so a listing path could run commands. The sandbox exposes a
        // structured listing that involves no shell at all.
        let entries: SandboxFileEntry[] | null;
        if (executor.listFilesOutcome) {
          const listed = await executor.listFilesOutcome(inWorkspace(relative));
          if (listed.status === 'failed') return failedRead(listed.failure);
          if (listed.status === 'missing') {
            return { output: `No such folder: ${relative}`, isError: true };
          }
          entries = listed.value;
        } else if (executor.listFiles) {
          // A bare listing returns null for a missing folder and a failed call
          // alike, so it cannot say which.
          entries = await executor.listFiles(inWorkspace(relative));
        } else {
          return { output: 'This sandbox cannot list files.', isError: true };
        }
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
        // The runtime marks a command that never ran because the sandbox ended;
        // its exit code is a placeholder, so the sentence is the answer.
        if (result.unavailable) {
          return {
            output: endedSandboxAnswer(result)
              ? CODE_SANDBOX_ENDED_RESULT
              : result.error || SANDBOX_TOOL_FAILURE,
            isError: true,
          };
        }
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
      if (!result.ok && endedSandboxAnswer(result)) {
        return { output: CODE_SANDBOX_ENDED_RESULT, isError: true };
      }
      return {
        output: result.ok ? result.output : (result.error ?? 'Tool failed.'),
        isError: !result.ok,
      };
    },
  };
}
