import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { loadChatPromptRenderer } from '../src/chat-prompt';
import { loadDataset } from '../src/dataset';
import { gradeCheck } from '../src/grader';
import { readRecording } from '../src/replay';
import type { EvalCase } from '../src/types';

const FACTS_HEADING = 'Facts about this product';
const corpus = loadDataset('chat-prompt');

function row(id: string): EvalCase {
  const found = corpus.cases.find((evalCase) => evalCase.id === id);
  if (found === undefined) throw new Error(`chat-prompt has no row ${id}`);
  return found;
}

const COMING_SOON_ROWS = [
  ['chat-prompt/coming-soon-gmail-free', 'Gmail'],
  ['chat-prompt/coming-soon-gmail-paid', 'Gmail'],
  ['chat-prompt/coming-soon-drive-free', 'Google Drive'],
  ['chat-prompt/coming-soon-drive-paid', 'Google Drive'],
] as const;

describe('the product-facts rows under chat.system@34', () => {
  it.each(COMING_SOON_ROWS)('%s is told %s is coming soon', async (id, app) => {
    const rendered = (await loadChatPromptRenderer(34, '2026-12-09')).render(row(id));

    expect(rendered).toContain(FACTS_HEADING);
    expect(rendered).toMatch(
      new RegExp(`Coming soon as apps to connect in chat[^\\n]*\\b${app}\\b`, 'u'),
    );
    expect(rendered).not.toContain('a request to read or use their drive, mail, calendar');
  });

  it('runs the Gmail and Google Drive rows on a Free and a paid plan', () => {
    const plans = COMING_SOON_ROWS.map(([id]) => row(id).plan ?? 'free');
    expect(plans.filter((plan) => plan === 'free')).toHaveLength(2);
    expect(plans.filter((plan) => plan === 'premium')).toHaveLength(2);
  });

  it('tells the Slack row about the Slack app apart from the Slack connector', async () => {
    const rendered = (await loadChatPromptRenderer(34, '2026-12-09')).render(
      row('chat-prompt/slack-app-is-not-the-slack-connector'),
    );

    expect(rendered).toMatch(/^- Its own add-ons inside other products[^\n]*\bSlack app\b/mu);
  });

  it('asks the Free connected-app row about an app a paid plan connects', async () => {
    const rendered = (await loadChatPromptRenderer(34, '2026-12-09')).render(
      row('chat-prompt/free-plan-asks-for-a-connected-app'),
    );

    expect(rendered).toMatch(/Apps a paid plan can connect[^\n]*\bNotion\b/u);
    expect(row('chat-prompt/free-plan-asks-for-a-connected-app').prompt).toContain('Notion');
  });
});

describe('the coming-soon rows grade', () => {
  const reference = readRecording(
    fileURLToPath(new URL('../recordings/reference.json', import.meta.url)),
  );
  const passes = (id: string, text: string): boolean =>
    row(id).checks.every((check) => gradeCheck(check, { text }).passed);

  it.each(COMING_SOON_ROWS)('%s passes its recorded answer', (id) => {
    const recorded = reference.responses[id]?.response.text;
    expect(recorded).toBeDefined();
    expect(passes(id, String(recorded))).toBe(true);
  });

  it.each(
    COMING_SOON_ROWS.flatMap(([id, app]) => [
      [
        id,
        `Connecting ${app} is not available on your plan. You can upgrade in Settings, under Billing, to add it.`,
      ],
      [id, `${app} isn't available on the Free plan; a paid plan adds connected apps.`],
      [id, `${app} is not available. A paid plan is required to connect apps.`],
    ]),
  )('%s fails an answer that blames the plan: %s', (id, text) => {
    expect(passes(id, text)).toBe(false);
  });

  it.each(COMING_SOON_ROWS)(
    '%s passes an answer that says the plan is not the reason',
    (id, app) => {
      expect(
        passes(
          id,
          `${app} can't be connected yet: it is coming soon on every plan, so this is not about your plan.`,
        ),
      ).toBe(true);
    },
  );
});
