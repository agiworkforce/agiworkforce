import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { claudeArguments, createClaudeEngine, modelAlias } from '../src/engines/claude.ts';
import { usdFromMicrousd } from '../src/engines/engine.ts';
import type { EngineRequest } from '../src/engines/engine.ts';

import { closeWorlds, createWorld, GITHUB_TOKEN, RUNNER_TOKEN } from './world.ts';

afterEach(closeWorlds);

const SOURCE = {
  PATH: process.env['PATH'],
  HOME: '/home/someone',
  ANTHROPIC_API_KEY: 'the-engines-own-key',
  IMPROVEMENT_RUNNER_TOKEN: RUNNER_TOKEN,
  IMPROVEMENT_GITHUB_TOKEN: GITHUB_TOKEN,
  GITHUB_TOKEN,
  AWS_SECRET_ACCESS_KEY: 'aws-secret',
};

function request(folder: string, changes: Partial<EngineRequest> = {}): EngineRequest {
  return {
    mode: 'edit',
    cwd: folder,
    scratch: folder,
    rules: 'the rules',
    prompt: 'the prompt; rm -rf $HOME',
    schema: { type: 'object' },
    modelTier: 'balanced',
    budgetMicrousd: 1_234_567,
    maxTurns: 9,
    timeoutMs: 20_000,
    signal: new AbortController().signal,
    ...changes,
  };
}

/** A program in place of the real one that writes down how it was started. */
async function stand(answer: string, exit = 0): Promise<{ folder: string; program: string }> {
  const { folder } = await createWorld();
  const program = join(folder, 'program');
  writeFileSync(
    program,
    `#!${process.execPath}
const fs = require('node:fs');
const input = fs.readFileSync(0, 'utf8');
fs.writeFileSync(${JSON.stringify(join(folder, 'started.json'))}, JSON.stringify({ args: process.argv.slice(2), env: process.env, input }));
process.stdout.write(${JSON.stringify(answer)});
process.exitCode = ${exit};
`,
  );
  chmodSync(program, 0o755);
  return { folder, program };
}

interface Started {
  args: string[];
  env: Record<string, string>;
  input: string;
}

function started(folder: string): Started {
  return JSON.parse(readFileSync(join(folder, 'started.json'), 'utf8')) as Started;
}

describe('the claude engine', () => {
  it('gets file tools only, no settings of this machine, and none of the runner’s secrets', async () => {
    const answer = { subtype: 'success', structured_output: { ok: 1 }, total_cost_usd: 0.0123 };
    const { folder, program } = await stand(JSON.stringify(answer));
    const result = await createClaudeEngine(SOURCE, program).ask(request(folder));
    expect(result).toMatchObject({ output: { ok: 1 }, failure: null, costMicrousd: 12_300 });

    const { args, env, input } = started(folder);
    expect(args).toEqual(
      expect.arrayContaining([
        '--tools=Read,Grep,Glob,Edit,Write',
        '--restricted',
        '--safe-mode',
        '--strict-mcp-config',
        '--max-budget-usd=1.234567',
        '--max-turns=9',
        '--model=sonnet',
      ]),
    );
    expect(args.join(' ')).not.toMatch(/Bash|WebFetch|WebSearch|bypass|dangerously/);
    expect(input).toBe('the prompt; rm -rf $HOME');
    expect(env['ANTHROPIC_API_KEY']).toBe('the-engines-own-key');
    expect(Object.values(env).join(' ')).not.toContain(RUNNER_TOKEN);
    expect(Object.values(env).join(' ')).not.toContain(GITHUB_TOKEN);
    expect(env['AWS_SECRET_ACCESS_KEY']).toBeUndefined();
  });

  it('cannot change files when it only reads', () => {
    const args = claudeArguments(request('/x', { mode: 'read' }), '/x/rules.md');
    expect(args).toContain('--tools=Read,Grep,Glob');
    expect(args).toContain('--permission-mode=dontAsk');
  });

  it.each([
    [
      { subtype: 'error_max_budget_usd', is_error: true, total_cost_usd: 1 },
      /money left/,
      1_000_000,
    ],
    [{ subtype: 'error_max_turns', is_error: true, total_cost_usd: 0.5 }, /turns/, 500_000],
    [{ subtype: 'success', result: 'words' }, /no answer/, null],
  ])('says why there is no answer: %j', async (answer, reason, cost) => {
    const { folder, program } = await stand(JSON.stringify(answer), 1);
    const result = await createClaudeEngine(SOURCE, program).ask(request(folder));
    expect(result.output).toBeNull();
    expect(result.failure).toMatch(reason);
    expect(result.costMicrousd).toBe(cost);
  });

  it('knows the tiers the founder can choose and refuses another', () => {
    expect(['fast', 'balanced', 'frontier'].map(modelAlias)).toEqual(['haiku', 'sonnet', 'opus']);
    expect(() => modelAlias('--dangerous')).toThrow(/no model for the tier/);
  });

  it('says when it is not installed', async () => {
    const status = await createClaudeEngine(SOURCE, '/nonexistent/claude').status();
    expect(status).toEqual({ ok: false, detail: 'the claude program is not installed' });
  });
});

describe('what a model call may cost', () => {
  it('is written without an exponent, however small', () => {
    expect(usdFromMicrousd(1)).toBe('0.000001');
  });
});
