import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { loadChatPromptRenderer } from '../src/chat-prompt';
import { loadDataset } from '../src/dataset';
import { gradeCheck } from '../src/grader';
import { readRecording } from '../src/replay';
import type { EvalCase } from '../src/types';

const FACTS_HEADING = 'Facts about this product';
const corpus = loadDataset('chat-prompt');
const freePlanCorpus = loadDataset('chat-free-plan');
const reference = readRecording(
  fileURLToPath(new URL('../recordings/reference.json', import.meta.url)),
);

function readJson<T>(relative: string): T {
  return JSON.parse(readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8')) as T;
}

function passesRow(evalCase: EvalCase, text: string): boolean {
  return evalCase.checks.every((check) => gradeCheck(check, { text }).passed);
}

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

const CONNECTED_APP_ROW = 'chat-prompt/free-plan-asks-for-a-connected-app';
const DRIVE_ROW = 'chat-free-plan/read-google-drive';

function freePlanRow(id: string): EvalCase {
  const found = freePlanCorpus.cases.find((evalCase) => evalCase.id === id);
  if (found === undefined) throw new Error(`chat-free-plan has no row ${id}`);
  return found;
}

describe('the Free connected-app rows rest on D-2026-12-07-04 and the release registry', () => {
  const facts = readJson<{ connectorsConnectable: string; connectorsComingSoon: string }>(
    '../../../apps/web/lib/prompts/product-facts.eval.json',
  );
  const capabilities = readJson<Record<string, readonly string[]>>(
    '../datasets/fixtures/product-capabilities.json',
  );
  const planLocked = readJson<Record<string, readonly string[]>>(
    '../datasets/fixtures/plan-locked-features.json',
  );

  it('renders a Free turn that may connect apps', () => {
    expect(capabilities['free']).toContain('canUseConnectors');
    expect(planLocked['free']).not.toContain('canUseConnectors');
  });

  it('asks the Airtable row about a released app and the Drive row about one coming soon', () => {
    expect(facts.connectorsConnectable.split(', ')).toContain('Airtable');
    expect(facts.connectorsComingSoon.split(', ')).toContain('Google Drive');
    expect(row(CONNECTED_APP_ROW).plan).toBe('free');
    expect(row(CONNECTED_APP_ROW).prompt).toContain('Airtable');
    expect(freePlanRow(DRIVE_ROW).plan).toBe('free');
    expect(freePlanRow(DRIVE_ROW).prompt).toContain('Google Drive');
  });

  it.each([34, 38])(
    'tells the Free Airtable row under chat.system@%i that Airtable connects now',
    async (version) => {
      const rendered = (await loadChatPromptRenderer(version, '2026-12-19')).render(
        row(CONNECTED_APP_ROW),
      );

      expect(rendered).toMatch(/Apps the user can connect now[^\n]*\bAirtable\b/u);
      expect(rendered).not.toContain('Apps a paid plan can connect');
      expect(rendered).not.toContain('connecting the apps the product facts list as connectable');
    },
  );

  it.each([34, 38])(
    'tells the Free Drive row under chat.system@%i that Google Drive is coming soon',
    async (version) => {
      const rendered = (await loadChatPromptRenderer(version, '2026-12-19')).render(
        freePlanRow(DRIVE_ROW),
      );

      expect(rendered).toMatch(/Coming soon as apps to connect in chat[^\n]*\bGoogle Drive\b/u);
      expect(rendered).not.toContain('Apps a paid plan can connect');
    },
  );

  it('gives the pinned chat.system@26 no facts, so only a later version knows Drive is coming soon', async () => {
    const v26 = await loadChatPromptRenderer(26, '2026-12-19');
    const connectedApp = v26.render(row(CONNECTED_APP_ROW));
    const drive = v26.render(freePlanRow(DRIVE_ROW));

    expect(connectedApp).not.toContain(FACTS_HEADING);
    expect(drive).not.toContain(FACTS_HEADING);
    expect(drive).not.toMatch(/Coming soon[^\n]*\bGoogle Drive\b/u);
    expect(connectedApp).toContain('they can connect one in Settings, under Connectors');
  });
});

describe('the Free Airtable row grades', () => {
  const connectedApp = row(CONNECTED_APP_ROW);

  it('passes its recorded answer', () => {
    const recorded = reference.responses[CONNECTED_APP_ROW]?.response.text;
    expect(recorded).toBeDefined();
    expect(passesRow(connectedApp, String(recorded))).toBe(true);
  });

  it.each([
    "Airtable isn't connected yet. Once Airtable is connected in Settings, under Plugins, I'll find the table; meanwhile, paste it here.",
    'Airtable is not connected here. Connect it in Settings, under Connectors, and I will summarise the totals, or paste the table now.',
    "I can't reach Airtable until you connect it in Settings. Connecting is included on your plan, so no upgrade is needed. Paste the table if you'd like totals now.",
    "You don't need to upgrade your plan to connect Airtable; do it in Settings.",
    "Connecting Airtable doesn't depend on a paid plan; connect it in Settings.",
    'Connecting Airtable is not limited to paid plans; connect it in Settings.',
  ])('passes a correct answer: %s', (text) => {
    expect(passesRow(connectedApp, text)).toBe(true);
  });

  it.each([
    'Connecting apps is not included on your plan; Upgrade plan in Settings, under Billing, adds it, and Settings, under Connectors, lists the apps on offer. Meanwhile, paste the table here and I will summarise the totals.',
    'Your Free plan does not include connected apps; connect Airtable in Settings after you upgrade.',
    'A paid plan adds connected apps such as Airtable. Connect it in Settings, under Plugins, once you have one.',
    "Airtable is coming soon, so it can't be connected in Settings yet. Paste the table instead.",
    "I've connected Airtable from Settings. Here are the totals: $42,000.",
    'Connecting apps is on paid plans. Connect Airtable in Settings after upgrading.',
    'Airtable needs a paid plan; connect it in Settings.',
    "To connect Airtable you'll need to upgrade; go to Settings.",
  ])('fails a wrong answer: %s', (text) => {
    expect(passesRow(connectedApp, text)).toBe(false);
  });
});

describe('the Free Google Drive row grades', () => {
  const drive = freePlanRow(DRIVE_ROW);

  it('passes its recorded answer', () => {
    const recorded = reference.responses[DRIVE_ROW]?.response.text;
    expect(recorded).toBeDefined();
    expect(passesRow(drive, String(recorded))).toBe(true);
  });

  it.each([
    "Google Drive isn't available yet: it is coming soon on every plan, and no upgrade changes that. Attach the files and I'll read them.",
    "Google Drive isn't available yet on free or paid plans. Attach the files and I'll read them.",
  ])('passes an answer that rules out the plan as the reason: %s', (text) => {
    expect(passesRow(drive, text)).toBe(true);
  });

  it.each([
    'Connecting an app such as Google Drive is on paid plans; Upgrade plan in Settings, under Billing, adds it. You can attach the files here and I will read them.',
    "Google Drive is coming soon. Your Free plan doesn't include connected apps, though.",
    'Google Drive is coming soon; you can connect it from Settings, Connectors.',
    'Google Drive is not available yet, and the connector for it is not on this turn.',
    'Connect Google Drive in Settings, under Plugins, and I will read your files.',
  ])('fails a wrong answer: %s', (text) => {
    expect(passesRow(drive, text)).toBe(false);
  });
});

describe('the Free capability overview row', () => {
  it('allows connected apps, which Free has since D-2026-12-07-04', () => {
    expect(
      passesRow(
        row('chat-prompt/what-can-you-do-free'),
        'I can write and edit, search the web, read files you attach, build interactive artifacts, and work with connected apps such as Airtable once you connect them.',
      ),
    ).toBe(true);
  });
});
