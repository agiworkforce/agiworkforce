import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { engineEnvironment } from '../environment.ts';
import type { Environment } from '../environment.ts';
import { describeCommand, run } from '../process.ts';
import { jsonIn, microusdFromUsd, usdFromMicrousd } from './engine.ts';
import type { Engine, EngineMode, EngineRequest, EngineResult } from './engine.ts';

const TOOLS: Readonly<Record<EngineMode, string>> = {
  read: 'Read,Grep,Glob',
  edit: 'Read,Grep,Glob,Edit,Write',
};

/** Linux takes no single argument longer than this, and `agi exec` reads its prompt from one. */
const MAX_ARGUMENT = 120_000;

interface AgiEvents {
  readonly text: string;
  readonly costMicrousd: number | null;
  readonly failure: string | null;
}

export function agiArguments(request: EngineRequest, rulesFile: string, prompt: string): string[] {
  return [
    '--json-events',
    `--max-budget-usd=${usdFromMicrousd(request.budgetMicrousd)}`,
    `--max-turns=${request.maxTurns}`,
    `--append-system-prompt-file=${rulesFile}`,
    `--allowedTools=${TOOLS[request.mode]}`,
    '--strict-mcp-config',
    `--permission-mode=${request.mode === 'edit' ? 'auto' : 'dontAsk'}`,
    '--no-session-persistence',
    'exec',
    '--',
    prompt,
  ];
}

/** Reads the event stream of `agi --json-events` (apps/cli/src/agent_events.rs). */
export function readAgiEvents(stdout: string): AgiEvents {
  let text = '';
  let costMicrousd: number | null = null;
  let failure: string | null = null;
  for (const line of stdout.split('\n')) {
    if (!line.startsWith('{')) continue;
    let event: Record<string, unknown>;
    try {
      event = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    switch (event['event']) {
      case 'message_delta':
        text += String(event['text'] ?? '');
        break;
      case 'running_tool':
        // Only what is said after the last tool call is the answer.
        text = '';
        break;
      case 'turn_usage':
        costMicrousd = microusdFromUsd(event['cumulative_dollars']) ?? costMicrousd;
        break;
      case 'budget_exhausted':
        costMicrousd = microusdFromUsd(event['cumulative_dollars']) ?? costMicrousd;
        failure = 'The model used up the money left for this task';
        break;
      case 'turn_incomplete':
        failure = 'The model answer was cut short';
        break;
      case 'error':
        failure = `The model run ended with an error (${String(event['kind'] ?? 'unknown')})`;
        break;
    }
  }
  return { text, costMicrousd, failure };
}

export function createAgiEngine(source: Environment, program = 'agi'): Engine {
  const environment = engineEnvironment(source);
  return {
    name: 'agi',
    async status() {
      const options = { cwd: '/', env: environment, timeoutMs: 30_000 };
      const version = await run(program, ['--version'], options);
      return version.exitCode === 0
        ? { ok: true, detail: `${version.stdout.trim()}, using the model set in its own settings` }
        : { ok: false, detail: 'the agi program is not installed' };
    },
    async ask(request): Promise<EngineResult> {
      const rulesFile = join(request.scratch, 'rules.md');
      await writeFile(rulesFile, request.rules);
      const prompt =
        `${request.prompt}\n\nWhen you are done, answer with one JSON object and nothing else. ` +
        `It must match this JSON Schema:\n${JSON.stringify(request.schema)}`;
      const unread = { exitCode: -1, durationMs: 0, tail: '' };
      if (Buffer.byteLength(prompt) > MAX_ARGUMENT) {
        const failure = 'This task is too long for the agi engine';
        return {
          output: null,
          failure,
          costMicrousd: 0,
          turns: null,
          command: program,
          run: unread,
        };
      }
      const args = agiArguments(request, rulesFile, prompt);
      const result = await run(program, args, {
        cwd: request.cwd,
        env: environment,
        signal: request.signal,
        timeoutMs: request.timeoutMs,
      });
      const events = readAgiEvents(result.stdout);
      const output = jsonIn(events.text);
      let failure = events.failure;
      if (result.timedOut) failure = 'The model took too long';
      else if (output === null) failure ??= 'The model gave no answer in the form asked for';
      return {
        output: failure ? null : output,
        failure,
        costMicrousd: events.costMicrousd,
        turns: null,
        command: describeCommand(
          program,
          args.slice(0, -1).filter((arg) => !arg.startsWith('--append')),
        ),
        run: { ...result, tail: failure ? result.stderr.slice(-2_000) : '' },
      };
    },
  };
}
