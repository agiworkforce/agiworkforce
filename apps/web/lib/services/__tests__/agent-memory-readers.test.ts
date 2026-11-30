// @vitest-environment node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const WEB_ROOT = join(__dirname, '..', '..', '..');

function source(path: string): string {
  return readFileSync(join(WEB_ROOT, path), 'utf8');
}

function sourceFiles(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory)) {
    const full = join(directory, entry);
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === '__tests__') continue;
      found.push(...sourceFiles(full));
    } else if (/\.tsx?$/.test(entry) && !/\.(test|spec)\.tsx?$/.test(entry)) {
      found.push(full);
    }
  }
  return found;
}

/**
 * Every file that reads or writes `user_memories` in the web app, and what
 * keeps it on the right side of the agent boundary. A new file that touches the
 * table fails here until someone decides which side it belongs to.
 */
const MEMORY_TABLE_FILES: Readonly<Record<string, string>> = {
  'app/api/memory/[id]/restore/route.ts': 'account only: agent_id is null in both reads',
  'app/api/memory/[id]/route.ts': 'account only: agent_id is null in get, update and delete',
  'app/api/memory/conflicts/route.ts': 'account only: replaced.agent_id is null',
  'app/api/memory/export/route.ts': 'includes agent rows, each labelled with its agent',
  'app/api/memory/import/route.ts': 'account only: the duplicate check reads agent_id is null',
  'app/api/memory/route.ts': 'account only: list and delete-all read agent_id is null',
  'app/api/memory/summary/route.ts': 'account only: agent_id is null',
  'app/api/memory/sync/route.ts':
    'account only: pull, status, count and push read agent_id is null',
  'app/api/user/export/route.ts':
    'the person’s whole export: every row, each agent row labelled with its agent',
  'lib/memory/import-store.ts': 'inserts account rows; agent_id keeps its null default',
  'lib/server/tools/memory-tools.ts':
    'project edit reads agent_id is null; the rest uses the ports',
  'lib/services/agent-memory-service.ts': 'one agent, one person: every statement names both',
  'lib/services/managed-memory-context-service.ts': 'memoryScopePredicate, writes and sweeps',
  'lib/services/memory-commands.ts':
    'agent thread: that agent only; otherwise memoryScopePredicate',
};

describe('who touches the memory tables', () => {
  it('lists every file with SQL on user_memories, so a new reader cannot skip the agent boundary', () => {
    const touching = sourceFiles(join(WEB_ROOT, 'app'))
      .concat(sourceFiles(join(WEB_ROOT, 'lib')))
      .filter((file) =>
        /\b(?:from|join|into|update)\s+(?:public\.)?user_memories\b/.test(
          readFileSync(file, 'utf8'),
        ),
      )
      .map((file) => relative(WEB_ROOT, file))
      .sort();
    expect(touching).toEqual(Object.keys(MEMORY_TABLE_FILES).sort());
  });

  it.each([
    'app/api/voice/live/sessions/lib/live-voice-context.ts',
    'lib/slack/slack-assistant-turn.ts',
  ])('%s keeps the default scope and never names an agent', (path) => {
    const text = source(path);
    expect(text).not.toMatch(/agentMemoryScope|conversationAgentMemory|readAgentMemoryChoice/);
    expect(text).not.toMatch(/memoryAgentId|agent_id/);
  });

  it('gives a scope that names no agent a predicate that reads only account rows', async () => {
    const { memoryScopePredicate, GLOBAL_MEMORY_SCOPE } =
      await import('../managed-memory-context-service');
    expect(memoryScopePredicate(GLOBAL_MEMORY_SCOPE, 0)).toContain('agent_id is null');
    expect(
      memoryScopePredicate({ projectId: 'p', usesGlobalMemory: false, agentId: null }, 3),
    ).toContain('agent_id is null');
  });

  it('refuses to build a predicate for an agent without the parameter that names it', async () => {
    const { memoryScopePredicate } = await import('../managed-memory-context-service');
    expect(() =>
      memoryScopePredicate(
        { projectId: null, usesGlobalMemory: true, agentId: 'a', usesAccountMemory: true },
        0,
      ),
    ).toThrow(/parameter index/);
  });
});
