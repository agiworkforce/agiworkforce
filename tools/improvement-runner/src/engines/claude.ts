import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { engineEnvironment } from '../environment.ts';
import type { Environment } from '../environment.ts';
import { ConfigurationError } from '../errors.ts';
import { describeCommand, run } from '../process.ts';
import { microusdFromUsd, usdFromMicrousd } from './engine.ts';
import type { Engine, EngineMode, EngineRequest, EngineResult } from './engine.ts';

/** The CLI's own names for a role, which it keeps pointed at the current model of that role. */
const MODEL_ALIASES: Readonly<Record<string, string>> = {
  fast: 'haiku',
  balanced: 'sonnet',
  frontier: 'opus',
};

const TOOLS: Readonly<Record<EngineMode, string>> = {
  read: 'Read,Grep,Glob',
  edit: 'Read,Grep,Glob,Edit,Write',
};

export function modelAlias(tier: string): string {
  const alias = MODEL_ALIASES[tier];
  if (!alias) throw new ConfigurationError(`The claude engine has no model for the tier "${tier}"`);
  return alias;
}

export function claudeArguments(request: EngineRequest, rulesFile: string): string[] {
  return [
    '--print',
    '--output-format=json',
    `--json-schema=${JSON.stringify(request.schema)}`,
    `--model=${modelAlias(request.modelTier)}`,
    `--max-budget-usd=${usdFromMicrousd(request.budgetMicrousd)}`,
    `--max-turns=${request.maxTurns}`,
    `--append-system-prompt-file=${rulesFile}`,
    // File tools only, held to this folder, with no settings, hooks, skills, plugins, saved
    // instructions or MCP servers of this machine or of the repository.
    `--tools=${TOOLS[request.mode]}`,
    '--restricted',
    '--safe-mode',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--no-chrome',
    `--permission-mode=${request.mode === 'edit' ? 'acceptEdits' : 'dontAsk'}`,
    '--permission-prompts=none',
    '--no-session-persistence',
  ];
}

interface ClaudeAnswer {
  readonly is_error?: boolean;
  readonly subtype?: string;
  readonly structured_output?: unknown;
  readonly total_cost_usd?: number;
  readonly num_turns?: number;
}

const FAILURES: Readonly<Record<string, string>> = {
  error_max_budget_usd: 'The model used up the money left for this task',
  error_max_turns: 'The model used up its turns without an answer',
  error_max_structured_output_retries: 'The model gave no answer in the form asked for',
  error_during_execution: 'The model run ended with an error',
};

export function readClaudeAnswer(stdout: string): ClaudeAnswer | null {
  try {
    const answer: unknown = JSON.parse(stdout);
    return answer !== null && typeof answer === 'object' ? (answer as ClaudeAnswer) : null;
  } catch {
    return null;
  }
}

export function createClaudeEngine(source: Environment, program = 'claude'): Engine {
  const environment = {
    ...engineEnvironment(source),
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  };
  return {
    name: 'claude',
    async status() {
      const options = { cwd: '/', env: environment, timeoutMs: 30_000 };
      const version = await run(program, ['--version'], options);
      if (version.exitCode !== 0) {
        return { ok: false, detail: 'the claude program is not installed' };
      }
      const signIn = await run(program, ['auth', 'status'], options);
      const signedIn = /"loggedIn":\s*true/.test(signIn.stdout);
      return {
        ok: signedIn,
        detail: `claude ${version.stdout.trim()}, ${signedIn ? 'signed in' : 'not signed in'}`,
      };
    },
    async ask(request): Promise<EngineResult> {
      const rulesFile = join(request.scratch, 'rules.md');
      await writeFile(rulesFile, request.rules);
      const args = claudeArguments(request, rulesFile);
      const result = await run(program, args, {
        cwd: request.cwd,
        env: environment,
        input: request.prompt,
        signal: request.signal,
        timeoutMs: request.timeoutMs,
      });
      const answer = readClaudeAnswer(result.stdout);
      const output = answer?.structured_output ?? null;
      let failure: string | null = null;
      if (result.timedOut) failure = 'The model took too long';
      else if (!answer) failure = 'The model program ended without an answer';
      else if (answer.is_error || output === null) {
        failure = FAILURES[answer.subtype ?? ''] ?? 'The model gave no answer';
      }
      return {
        output,
        failure,
        costMicrousd: microusdFromUsd(answer?.total_cost_usd),
        turns: answer?.num_turns ?? null,
        // The schema and the rules are long and always the same; the prompt is not shown at all.
        command: describeCommand(
          program,
          args.filter((arg) => !/^--(json-schema|append-system-prompt-file)=/.test(arg)),
        ),
        run: { ...result, tail: failure ? result.stderr.slice(-2_000) : '' },
      };
    },
  };
}
