import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '../../..');
const adsRoot = resolve(webRoot, 'lib/ads');
const llmRoot = resolve(webRoot, 'app/api/llm');

function sources(root: string): string[] {
  return readdirSync(root).flatMap((name) => {
    if (name === 'node_modules' || name === '__tests__') return [];
    const path = join(root, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Every module specifier a file imports, re-exports or loads dynamically, types included. */
function specifiers(source: string): string[] {
  const found: string[] = [];
  const pattern = /(?:from\s+|import\s*\(\s*|import\s+|require\(\s*)['"]([^'"]+)['"]/g;
  for (const match of source.matchAll(pattern)) found.push(match[1] as string);
  return found;
}

/**
 * The answer path: the chat route, its tool loop, its prompt assembly and its
 * stream. The classifier needs a prompt of its own, so the prompt registry and
 * manifest are not on this list, only what builds a chat turn's prompt.
 */
const ANSWER_PATH =
  /^@\/app\/api\/llm(\/|$)|^@\/lib\/prompts\/(chat-system-prompt|conversation-instructions|instruction-precedence|prompt-variants|product-capability-facts)|(^|\/)(tool-loop|stream-transform|response-builder|request-processor|useChatStream)(\b|$)/;

describe('ads isolation (README section 1)', () => {
  it('the ads module imports nothing from the answer path, types included', () => {
    const offenders = sources(adsRoot).flatMap((file) =>
      specifiers(readFileSync(file, 'utf8'))
        .filter((specifier) => ANSWER_PATH.test(specifier))
        .map((specifier) => `${relative(webRoot, file)} imports ${specifier}`),
    );

    expect(offenders).toEqual([]);
  });

  it('no relative import of the ads module reaches into the chat route', () => {
    const offenders = sources(adsRoot).flatMap((file) =>
      specifiers(readFileSync(file, 'utf8'))
        .filter((specifier) => specifier.startsWith('.'))
        .filter((specifier) => resolve(dirname(file), specifier).startsWith(llmRoot))
        .map((specifier) => `${relative(webRoot, file)} imports ${specifier}`),
    );

    expect(offenders).toEqual([]);
  });

  it('at most one file under app/api/llm imports the ads module, and it is the persistence file', () => {
    const importers = sources(llmRoot)
      .filter((file) =>
        specifiers(readFileSync(file, 'utf8')).some((s) => /^@\/lib\/ads(\/|$)/.test(s)),
      )
      .map((file) => relative(webRoot, file));

    expect(importers.length).toBeLessThanOrEqual(1);
    for (const importer of importers) {
      expect(importer).toBe('app/api/llm/v1/chat/completions/lib/assistant-turn-persistence.ts');
    }
  });

  it('the chat route can reach only the recorder entry, never the classifier, provider or routes', () => {
    const entry = readFileSync(join(adsRoot, 'index.ts'), 'utf8');
    const exported = specifiers(entry);

    expect(exported).toEqual(['./turn-facts-recorder', './turn-facts-recorder']);
  });

  it('the recorder takes plain facts, with no import from the chat route or the ads decision path', () => {
    const imports = specifiers(readFileSync(join(adsRoot, 'turn-facts-recorder.ts'), 'utf8'));

    expect(
      imports.filter((specifier) => /decision-service|classifier|provider|route/.test(specifier)),
    ).toEqual([]);
  });

  it('only the ads routes import the classifier, and the decision service takes it as a dependency', () => {
    const importers = sources(webRoot)
      .filter((file) => !file.startsWith(join(adsRoot, 'classifier')))
      .filter((file) =>
        specifiers(readFileSync(file, 'utf8')).some((s) =>
          /lib\/ads\/classifier|^\.\/classifier/.test(s),
        ),
      )
      .map((file) => relative(webRoot, file))
      .sort();

    expect(importers).toEqual([
      'app/api/ads/decision/route.ts',
      'lib/ads/config.ts',
      'lib/ads/decision-service.ts',
    ]);
    const service = readFileSync(join(adsRoot, 'decision-service.ts'), 'utf8');
    expect(service).toMatch(/import type \{ AdClassifier \} from '\.\/classifier'/);
    expect(service).not.toMatch(/modelAdClassifier/);
  });

  it('writes no ad state into messages, message metadata, analytics or logs', () => {
    for (const file of sources(adsRoot)) {
      const source = readFileSync(file, 'utf8');
      const rel = relative(webRoot, file);
      expect(source, rel).not.toMatch(/(insert into|update|delete from)\s+(public\.)?web_messages/);
      expect(source, rel).not.toMatch(/product-analytics|trackProductEvent|posthog/i);
    }
  });

  it('never logs a message text', () => {
    for (const file of sources(adsRoot)) {
      if (file.includes(`${join(adsRoot, 'classifier')}`)) continue;
      const source = readFileSync(file, 'utf8');
      const loggerCalls = [...source.matchAll(/logger\.\w+\(([\s\S]*?)\);/g)].map(
        (match) => match[1] as string,
      );
      for (const call of loggerCalls) {
        expect(call, relative(webRoot, file)).not.toMatch(/userText|answerText|texts\b|content/);
      }
    }
  });
});
