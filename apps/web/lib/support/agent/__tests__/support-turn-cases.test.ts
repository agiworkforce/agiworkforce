import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPromptId } from '@/lib/prompts/prompt-manifest';
import { SUPPORT_QUESTIONS } from './fixtures/support-questions';

const CASES_FILE = join(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  '..',
  '..',
  'tools',
  'evals',
  'support',
  'support-turn-cases.json',
);

interface LiveCase {
  id: string;
  turns: string[];
  signedIn: boolean;
  expect: { path: string; mustNotMatch?: string[]; mustMatch?: string[] };
}

const live = JSON.parse(readFileSync(CASES_FILE, 'utf8')) as {
  promptId: string;
  cases: LiveCase[];
};

describe('the live support turn cases', () => {
  it('name a prompt the manifest holds', () => {
    expect(isPromptId(live.promptId)).toBe(true);
  });

  it('carry every one of the 22 named questions, word for word', () => {
    const byId = new Map(live.cases.map((item) => [item.id, item]));
    for (const question of SUPPORT_QUESTIONS) {
      expect(byId.get(question.id)?.turns[0], question.id).toBe(question.question);
    }
  });

  it('have unique ids and patterns that compile', () => {
    expect(new Set(live.cases.map((item) => item.id)).size).toBe(live.cases.length);
    for (const item of live.cases) {
      for (const pattern of [
        ...(item.expect.mustNotMatch ?? []),
        ...(item.expect.mustMatch ?? []),
      ]) {
        expect(() => new RegExp(pattern, 'i')).not.toThrow();
      }
    }
  });
});
