import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { createClarifyToolDefinition } from '@/lib/services/clarify-tool-service';
import { createManagedOfficeFileToolDefinition } from '@/lib/services/managed-office-file-service';

const CORPUS = path.resolve(
  import.meta.dirname,
  '../../../../../tools/evals/datasets/chat-free-plan.json',
);

interface CorpusTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: unknown;
}

const corpus = JSON.parse(readFileSync(CORPUS, 'utf8')) as {
  cases: { id: string; tools?: CorpusTool[] }[];
};

function asCorpusTool(definition: {
  function: { name: string; description: string; parameters: unknown };
}): CorpusTool {
  return {
    name: definition.function.name,
    description: definition.function.description,
    inputSchema: definition.function.parameters,
  };
}

describe('the Free plan eval corpus', () => {
  it('offers the clarify card and the file tool exactly as the chat route does', () => {
    const product = new Map(
      [createClarifyToolDefinition(), createManagedOfficeFileToolDefinition()].map((definition) => [
        definition.function.name,
        asCorpusTool(definition),
      ]),
    );
    let compared = 0;
    for (const row of corpus.cases) {
      for (const tool of row.tools ?? []) {
        const expected = product.get(tool.name);
        if (expected === undefined) continue;
        expect(tool, `${row.id} ${tool.name}`).toEqual(expected);
        compared += 1;
      }
    }
    expect(compared).toBeGreaterThanOrEqual(3);
  });
});
