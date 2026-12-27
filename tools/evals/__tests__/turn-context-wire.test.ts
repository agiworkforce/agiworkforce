import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { loadChatPromptRenderer, withChatPrompt } from '../src/chat-prompt';
import { loadDataset, parseDataset } from '../src/dataset';
import { providerResponder, type StreamingAdapter } from '../src/provider';
import type { EvalCase, EvalTurn } from '../src/types';

const repoFile = (path: string) => fileURLToPath(new URL(`../../../${path}`, import.meta.url));

interface CatalogModel {
  readonly id: string;
  readonly provider: string;
  readonly cachePolicy?: {
    readonly explicitBreakpoints?: boolean;
    readonly effortUpdates?: boolean;
  };
}

interface AdapterFactory {
  readonly createProviderAdapter: (
    id: string,
    config: Readonly<Record<string, unknown>>,
  ) => StreamingAdapter;
}

interface SentItem {
  readonly role?: string;
  readonly type?: string;
  readonly content?: unknown;
}

const catalog = JSON.parse(
  readFileSync(repoFile('packages/contracts/types/src/models.json'), 'utf8'),
) as { readonly models: Readonly<Record<string, CatalogModel>> };

function modelOf(provider: string, matches: (model: CatalogModel) => boolean): string {
  const model = Object.values(catalog.models).find(
    (candidate) => candidate.provider === provider && matches(candidate),
  );
  if (!model) throw new Error(`the catalog has no ${provider} model for this test`);
  return model.id;
}

const GPT = modelOf('openai', (model) => model.cachePolicy?.explicitBreakpoints === true);

const CLAUDE = modelOf('anthropic', (model) => model.cachePolicy?.effortUpdates === true);

const corpus = loadDataset('chat-prompt');

/** The history a live run sends for a row, through the adapter the product runs. */
async function sent(adapterId: string, model: string, evalCase: EvalCase): Promise<SentItem[]> {
  const factory = (await import(
    pathToFileURL(repoFile('packages/ai/providers/factory/src/index.ts')).href
  )) as AdapterFactory;
  let body: Record<string, unknown> = {};
  const adapter = factory.createProviderAdapter(adapterId, {
    apiKey: 'test-key',
    fetch: async (_input: unknown, init?: RequestInit) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response('{"error":{"message":"stop"}}', { status: 400 });
    },
  });
  const [dataset] = withChatPrompt(
    [{ ...corpus, cases: [evalCase] }],
    await loadChatPromptRenderer(26, '2026-11-29'),
  );
  const respond = providerResponder({
    adapter,
    providerModelId: model,
    dataset: dataset!,
    pricing: null,
  });
  await respond(dataset!.cases[0]!).catch(() => undefined);
  const items = body['input'] ?? body['messages'];
  if (!Array.isArray(items)) throw new Error(`nothing was sent to ${adapterId}`);
  return items as SentItem[];
}

const holdsContext = (item: SentItem) => JSON.stringify(item).includes('<turn_context>');

function row(id: string): EvalCase {
  const found = corpus.cases.find((entry) => entry.id === id);
  if (!found) throw new Error(`no row ${id}`);
  return found;
}

describe('the turn context an eval sends', () => {
  it('reaches GPT as the developer message the chat route sends, not in the words of the person', async () => {
    const asked = row('chat-prompt/public-office-contact');
    const items = await sent('openai', GPT, asked);

    const context = items.filter(holdsContext);
    expect(context.map((item) => item.role)).toEqual(['developer']);
    const before = items[items.indexOf(context[0]!) - 1]!;
    expect(before.role).toBe('user');
    expect(JSON.stringify(before.content)).toContain(asked.prompt);
  });

  it.each([
    ['openai', GPT, 'developer', 'function_call_output'],
    ['anthropic', CLAUDE, 'system', 'tool_result'],
  ] as const)(
    'follows the results on its own when the row ends in them: %s',
    async (adapterId, model, role, results) => {
      const items = await sent(adapterId, model, row('chat-prompt/edit-done-after-tool-result'));

      expect(items.filter(holdsContext)).toEqual([items.at(-1)]);
      expect(items.at(-1)?.role).toBe(role);
      expect(JSON.stringify(items.at(-1))).toContain('Their last request still stands');
      expect(JSON.stringify(items.at(-2))).toContain(results);
    },
  );
});

describe('steps a row declares', () => {
  const steps = row('chat-prompt/edit-done-after-tool-result').steps!;
  const parseWith = (broken: readonly EvalTurn[]) => () =>
    parseDataset({
      ...corpus,
      cases: [{ ...row('chat-prompt/edit-done-after-tool-result'), steps: broken }],
    });

  it('end in a tool result and hold no words of the person', () => {
    expect(parseWith(steps)).not.toThrow();
    expect(parseWith(steps.slice(0, 1))).toThrow('end in a tool result');
    expect(parseWith([{ role: 'user', content: 'And the changelog.' }, ...steps])).toThrow(
      'no user turn',
    );
  });
});
