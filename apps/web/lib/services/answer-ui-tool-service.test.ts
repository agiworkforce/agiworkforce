import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { containsAnswerUiHtml, parseInteractiveCardDelta } from '@agiworkforce/cloud-contracts';
import {
  ANSWER_UI_CARD_KIND,
  INTERACTIVE_CARD_MAX_SERIALIZED_LENGTH,
  answerUiControls,
  answerUiInitialValues,
  renderAnswerUiTemplate,
  walkAnswerUiBlocks,
  type AnswerUiBlock,
  type AnswerUiCardBody,
  type InteractiveCard,
} from '@agiworkforce/types';
import {
  answerUiFallbackText,
  answerUiToolDefinition,
  executeAnswerUiTool,
  normalizeAnswerUiInput,
} from './answer-ui-tool-service';

const NOW = () => new Date('2026-10-25T10:00:00.000Z');

function bodyOf(card: InteractiveCard): AnswerUiCardBody {
  if (!card.recognized || card.kind !== ANSWER_UI_CARD_KIND)
    throw new Error('not an answer UI card');
  return card.body;
}

function render(args: Record<string, unknown>) {
  const outcome = executeAnswerUiTool(args, { toolCallId: 'toolu_1', now: NOW });
  if (!outcome.ok) throw new Error(outcome.content);
  return { outcome, body: bodyOf(outcome.card) };
}

function blockOf<T extends AnswerUiBlock['type']>(
  body: AnswerUiCardBody,
  type: T,
): Extract<AnswerUiBlock, { type: T }> {
  const found: AnswerUiBlock[] = [];
  const walk = (blocks: AnswerUiBlock[]) => {
    for (const block of blocks) {
      found.push(block);
      if ('blocks' in block) walk(block.blocks);
    }
  };
  walk(body.blocks);
  const match = found.find((block) => block.type === type);
  if (!match) throw new Error(`no ${type} block`);
  return match as Extract<AnswerUiBlock, { type: T }>;
}

function walkReadouts(body: AnswerUiCardBody): string[] {
  const templates: string[] = [];
  walkAnswerUiBlocks(body.blocks, (block) => {
    if (block.type === 'readout') templates.push(block.value);
    else if ('readout' in block && typeof block.readout === 'string') templates.push(block.readout);
  });
  return templates;
}

describe('render_answer_ui tool definition', () => {
  it('is the same object on every call, so the cached tool list never changes', () => {
    expect(JSON.stringify(answerUiToolDefinition())).toBe(JSON.stringify(answerUiToolDefinition()));
  });

  it('names the answers that get UI without being asked, as the leaders draw them', () => {
    const description = answerUiToolDefinition().function.description;
    expect(description).toMatch(/without being asked/);
    expect(description).toMatch(
      /rate, growth, loan, savings or projection calculation gets a keyvalue card of the key figures plus a chart/,
    );
    expect(description).toMatch(
      /sliders with a readout when the user is likely to vary the inputs/,
    );
    expect(description).toMatch(
      /one slider for every input they could vary \(amount, rate, term, regular deposit\), not only the one just mentioned, each starting at the value your text uses/,
    );
    expect(description).toMatch(/multi-day plan or trip gets a checklist and a budget readout/);
    expect(description).toMatch(/choosing between options gets cards in columns/);
    expect(description).toMatch(/process the user will carry out gets numbered steps/);
  });

  it('keeps plain answers plain', () => {
    const description = answerUiToolDefinition().function.description;
    expect(description).toMatch(
      /A single fact, a definition, a short explanation, code or writing gets no UI/,
    );
    expect(description).not.toMatch(/most answers need no UI/);
  });

  it('asks for a text answer that is complete without the UI', () => {
    const description = answerUiToolDefinition().function.description;
    expect(description).toMatch(
      /must read complete on its own, because some apps show only the text/,
    );
    expect(description).not.toMatch(/at most one short sentence/);
    const { outcome } = render({ blocks: [{ type: 'text', text: 'Hello' }] });
    expect(outcome.content).toMatch(
      /If your text does not yet answer the question on its own, finish it/,
    );
    expect(outcome.content).not.toMatch(/at most a sentence or two/);
  });

  it('keeps the formula and template rules', () => {
    const description = answerUiToolDefinition().function.description;
    expect(description).toContain(
      '{= expression} computes with + - * / ^ ( ) over slider and number ids',
    );
    expect(description).toContain('"=rent"');
    expect(description).toContain('computes with + - * / ^ ( )');
  });

  it('teaches a growth calculator whose amount, rate, term and deposit all slide', () => {
    const description = answerUiToolDefinition().function.description;
    const example = /the balance is "(\$\{=[^"]+\})"/.exec(description)?.[1];
    expect(example).toBeDefined();
    const slider = (id: string, value: number, max: number, unit?: string) => ({
      type: 'slider',
      id,
      label: id,
      min: 0,
      max,
      step: 1,
      value,
      ...(unit ? { unit } : {}),
    });
    const { body } = render({
      blocks: [
        slider('principal', 5000, 100000, '$'),
        slider('rate', 6, 20, '%'),
        slider('years', 10, 40),
        slider('monthly', 100, 2000, '$'),
        { type: 'readout', id: 'total', label: 'Balance', value: example },
      ],
    });
    const controls = answerUiControls(body);
    const shown = (values: Record<string, number>) =>
      renderAnswerUiTemplate(blockOf(body, 'readout').value, controls, {
        ...answerUiInitialValues(body),
        ...values,
      });
    // Exact values: 9,096.98367 with no deposit; 25,484.91835 with $100 a month (R09);
    // 20,193.69420 at 7% over 20 years with no deposit; 72,286.36023 with $100 a month.
    expect(shown({ monthly: 0 })).toBe('$9,096.98');
    expect(shown({})).toBe('$25,484.92');
    expect(shown({ rate: 7, years: 20, monthly: 0 })).toBe('$20,193.69');
    expect(shown({ rate: 7, years: 20 })).toBe('$72,286.36');
  });

  it('reads a ** power the way code writes it', () => {
    const { body } = render({
      blocks: [
        { type: 'slider', id: 'years', label: 'Years', min: 1, max: 30, step: 1, value: 10 },
        {
          type: 'readout',
          id: 'total',
          label: 'Total',
          value: '${= 5000 * 1.005 ** (years * 12)}',
        },
      ],
    });
    const [template] = walkReadouts(body);
    expect(template).toBe('${= 5000 * 1.005 ^ (years * 12)}');
    expect(
      renderAnswerUiTemplate(template!, answerUiControls(body), answerUiInitialValues(body)),
    ).toBe('$9,096.98');
  });

  it('leaves out a readout whose only formula is outside the grammar, and says why', () => {
    const { body, outcome } = render({
      blocks: [
        { type: 'slider', id: 'years', label: 'Years', min: 1, max: 30, step: 1, value: 10 },
        { type: 'readout', id: 'total', label: 'Total', value: '${= sqrt(years) * 100}' },
      ],
    });
    expect(blockOf(body, 'slider').id).toBe('years');
    expect(walkReadouts(body)).toEqual([]);
    expect(outcome.content).toMatch(/Removed a formula that used something other than/);
    expect(outcome.content).toMatch(/give that figure in text/);
  });

  it('keeps a readout that still shows a figure after a broken slot is removed', () => {
    const { body } = render({
      blocks: [
        { type: 'slider', id: 'rent', label: 'Rent', min: 0, max: 100, value: 40 },
        { type: 'readout', id: 'total', label: 'Total', value: 'Rent {rent}, root {= sqrt(rent)}' },
      ],
    });
    expect(walkReadouts(body)).toEqual(['Rent {rent}, root']);
  });
});

describe('render_answer_ui input repair', () => {
  it('builds a valid card from a loose, small-model style call', () => {
    const { body, outcome } = render({
      title: 'Budget <b>planner</b>',
      blocks: JSON.stringify([
        { kind: 'paragraph', content: 'Set your numbers.' },
        { type: 'range', label: 'Monthly rent', min: '0', max: '4000', default: '1500', unit: '$' },
        { type: 'number', label: 'Income', value: '5,000' },
        { type: 'stat', label: 'Left', formula: '= income - monthly_rent' },
        {
          type: 'bar',
          title: 'Spending',
          labels: ['Rent', 'Food'],
          series: [{ name: 'USD', values: ['=Monthly rent', 400] }],
        },
        { type: 'radio', label: 'Plan', options: ['Free', 'Plus', 'Pro'], selected: 'plus' },
        { type: 'todo', title: 'QA', items: ['Check links', { text: 'Check forms', done: true }] },
        {
          type: 'buttons',
          buttons: [{ label: 'Apply', message: 'Use rent {{monthly_rent}} on the {plan} plan' }],
        },
      ]),
    });

    expect(parseInteractiveCardDelta({ card: outcome.card })?.recognized).toBe(true);
    expect(body.title).toBe('Budget planner');
    const slider = blockOf(body, 'slider');
    expect(slider).toMatchObject({
      id: 'monthly_rent',
      min: 0,
      max: 4000,
      value: 1500,
      unitPosition: 'prefix',
    });
    expect(blockOf(body, 'readout').value).toBe('{= income - monthly_rent}');
    expect(blockOf(body, 'chart').series[0]?.points[0]?.y).toBe('=monthly_rent');
    expect(blockOf(body, 'choice')).toMatchObject({ style: 'radio', selected: ['plus'] });
    expect(blockOf(body, 'checklist').items.map((item) => item.checked)).toEqual([false, true]);
    expect(blockOf(body, 'actions').buttons[0]).toMatchObject({
      action: 'send',
      template: 'Use rent {monthly_rent} on the {plan} plan',
      primary: true,
    });
  });

  it('strips html and unsafe links instead of rejecting the answer', () => {
    const { body } = render({
      blocks: [
        {
          type: 'text',
          text: 'Hi <script>alert(1)</script>[click](javascript:alert(1)) ![x](http://t.test/p.png)',
        },
        {
          type: 'gallery',
          images: [
            { url: 'http://t.test/a.png', alt: 'a' },
            { url: 'https://t.test/b.png', alt: 'b' },
          ],
        },
        {
          type: 'actions',
          buttons: [
            { label: 'Open', action: 'link', url: 'javascript:alert(1)' },
            { label: 'Docs', url: 'https://example.com/docs' },
          ],
        },
      ],
    });
    expect(blockOf(body, 'text').markdown).toBe('Hi click x');
    expect(blockOf(body, 'gallery').images.map((image) => image.url)).toEqual([
      'https://t.test/b.png',
    ]);
    expect(blockOf(body, 'actions').buttons.map((button) => button.label)).toEqual(['Docs']);
  });

  it.each([
    [
      'a split script element',
      'Hi <scr<script>x</script>ipt>alert(1)</scr<script>x</script>ipt>!',
      'Hi alert(1)!',
    ],
    ['a split tag', 'a <<b>b>c', 'a c'],
    ['a split comment', 'a <!<!-- x -->-- y -->b', 'a b'],
    [
      'a nested split script element',
      `Hi ${'<scr<script>x</script>ipt>'.repeat(3)}y${'</scr<script>x</script>ipt>'.repeat(3)}`,
      'Hi y',
    ],
    ['an upper case style element', 'a <STYLE>p{}</Style >b', 'a b'],
    ['a template element', 'a <template><b>x</b></template>b', 'a b'],
    ['a comparison beside a tag', 'a < b <b>x</b>', 'a < b x'],
    [
      'a tag whose attributes hide a split style element',
      '<a onclick=evil() <sty<style></style>le>></style>',
      null,
    ],
    [
      'a tag with a javascript link around a split script element',
      '<a href="javascript:evil()" <scr<script></script>ipt>></script>click',
      'click',
    ],
    [
      'tags nested past the pass limit',
      '<b <s<s<s<s<s<s<s<s<style></style>tyle>tyle></style>tyle></style>tyle></style>tyle></style>tyle></style>tyle></style>tyle></style>></style>',
      '‹b >',
    ],
    [
      'tags nested deeper than the pass limit',
      `x ${'<a '.repeat(40)}${'>'.repeat(40)} y`,
      `x ${'‹a '.repeat(32)}${'>'.repeat(32)} y`,
    ],
  ])('strips %s as the earlier code did', (_label, input, expected) => {
    const { body } = render({
      blocks: [
        { type: 'text', text: 'ok' },
        { type: 'text', text: input },
      ],
    });
    const markdowns = body.blocks.flatMap((block) =>
      block.type === 'text' ? [block.markdown] : [],
    );
    expect(markdowns).toEqual(expected === null ? ['ok'] : ['ok', expected]);
  });

  it.each([
    ['unclosed script elements', '<script '.repeat(12_000)],
    ['unclosed comment openers', '<!--'.repeat(25_000)],
    ['unclosed tags', '<a '.repeat(33_000)],
    ['script closers followed by spaces', `<script>${'</script '.repeat(12_000)}`],
  ])('cleans %s of 100000 characters in linear time', (_label, input) => {
    const started = performance.now();
    const { body } = render({ blocks: [{ type: 'text', text: `ok ${input}` }] });
    expect(containsAnswerUiHtml(blockOf(body, 'text').markdown)).toBe(false);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it('removes template slots that name no control rather than failing', () => {
    const { body, outcome } = render({
      blocks: [
        { type: 'slider', id: 'rent', label: 'Rent', min: 0, max: 100 },
        { type: 'readout', label: 'Total', value: 'Rent {rent}, tax {tax}, sum {= rent + tax}' },
      ],
    });
    expect(blockOf(body, 'readout').value).toBe('Rent {rent}, tax , sum');
    expect(outcome.content).toMatch(/Removed template slots/);
  });

  it('drops a doubled currency sign in front of a prefixed slider', () => {
    const { body } = render({
      blocks: [
        { type: 'slider', id: 'rent', label: 'Rent', min: 0, max: 100, unit: '$' },
        { type: 'readout', label: 'Rent', value: 'You pay ${rent}' },
      ],
    });
    expect(blockOf(body, 'readout').value).toBe('You pay {rent}');
  });

  it('turns an action panel, status list, steps and files into their blocks', () => {
    const { body } = render({
      blocks: [
        {
          type: 'action_panel',
          title: 'Review',
          text: 'Two checks failed.',
          buttons: [
            { label: 'Copy note', action: 'copy', message: 'Fix contrast' },
            { label: 'Explain', message: 'Explain the failures' },
          ],
        },
        {
          type: 'status',
          items: [
            { label: 'Contrast', status: 'Failed' },
            { label: 'Links', status: 'Passed' },
            { label: 'Forms', status: 'Not tested' },
          ],
        },
        {
          type: 'timeline',
          items: [
            { title: 'Plan', status: 'Complete' },
            { title: 'Build', status: 'In progress' },
          ],
        },
        {
          type: 'files',
          items: [
            { name: 'report.pdf', text: 'Q3 report', url: 'https://example.com/report.pdf' },
            { name: 'config.json', url: 'https://example.com/config.json' },
          ],
        },
        { type: 'follow_ups', items: ['Show more code block types', 'Explain diffs'] },
      ],
    });
    const panel = blockOf(body, 'card');
    expect(panel.blocks.map((block) => block.type)).toEqual(['text', 'actions']);
    expect(blockOf(body, 'status').items.map((item) => item.tone)).toEqual([
      'danger',
      'success',
      'neutral',
    ]);
    expect(blockOf(body, 'steps').items.map((item) => item.tone)).toEqual(['success', 'warning']);
    expect(blockOf(body, 'files').items.map((item) => item.fileType)).toEqual(['PDF', 'JSON']);
    expect(blockOf(body, 'suggestions').items.map((item) => item.text)).toEqual([
      'Show more code block types',
      'Explain diffs',
    ]);
  });

  it('flattens columns nested past the depth limit and splits more than four columns', () => {
    const { body } = render({
      blocks: [
        {
          type: 'columns',
          blocks: Array.from({ length: 6 }, (_, index) => ({
            title: `Plan ${index + 1}`,
            blocks: [
              {
                type: 'card',
                title: 'inner',
                blocks: [{ type: 'card', title: 'deep', text: 'x' }],
              },
            ],
          })),
        },
      ],
    });
    expect(body.blocks.map((block) => block.type)).toEqual(['columns', 'columns']);
    const [first] = body.blocks;
    if (first?.type !== 'columns') throw new Error('expected columns');
    expect(first.blocks).toHaveLength(4);
    const card = first.blocks[0];
    if (card?.type !== 'card') throw new Error('expected a card column');
    expect(card.blocks.every((child) => child.type !== 'card' || child.blocks.length === 0)).toBe(
      true,
    );
  });

  it('reports nothing usable as an error so the model answers in text', () => {
    const outcome = executeAnswerUiTool(
      { blocks: [{ type: 'iframe' }, 42] },
      { toolCallId: 't', now: NOW },
    );
    expect(outcome).toEqual({ ok: false, content: expect.stringMatching(/Answer in plain text/) });
  });

  it('leaves out trailing blocks that do not fit one card and says so', () => {
    const outcome = executeAnswerUiTool(
      {
        blocks: Array.from({ length: 12 }, (_, index) => ({
          type: 'text',
          text: `${index} ${'word '.repeat(300)}`,
        })),
      },
      { toolCallId: 'toolu_big', now: NOW },
    );
    if (!outcome.ok) throw new Error(outcome.content);
    expect(JSON.stringify(outcome.card).length).toBeLessThanOrEqual(
      INTERACTIVE_CARD_MAX_SERIALIZED_LENGTH,
    );
    expect(bodyOf(outcome.card).blocks.length).toBeLessThan(12);
    expect(outcome.content).toMatch(/did not fit and were left out/);
  });
});

describe('render_answer_ui files', () => {
  it('drops a file with no https url instead of showing an example card', () => {
    const { body } = render({
      title: 'Files',
      blocks: [
        {
          type: 'files',
          items: [{ name: 'summary.txt' }, { name: 'kept.csv', url: 'https://example.com/k.csv' }],
        },
      ],
    });
    expect(blockOf(body, 'files').items.map((item) => item.name)).toEqual(['kept.csv']);
  });

  it('shows no files block when none has a url', () => {
    const { body } = render({
      title: 'Files',
      blocks: [
        { type: 'text', text: 'Here.' },
        { type: 'files', items: [{ name: 'summary.txt' }] },
      ],
    });
    expect(body.blocks.some((block) => block.type === 'files')).toBe(false);
  });
});

describe('render_answer_ui chart points', () => {
  const values = Array.from({ length: 34 }, (_, index) => Number((index * 0.15).toFixed(2)));

  it('keeps the whole range of a line chart that has more points than the limit', () => {
    const { body } = render({
      title: 'Curve',
      blocks: [{ type: 'line', title: 'y', series: [{ name: 'y', values }] }],
    });
    const points = blockOf(body, 'chart').series[0]?.points ?? [];
    expect(points).toHaveLength(24);
    expect(points[0]?.y).toBe(0);
    expect(points[points.length - 1]?.y).toBe(values[values.length - 1]);
  });

  it('still cuts a bar chart to its category limit', () => {
    const { body } = render({
      title: 'Bars',
      blocks: [{ type: 'bar', title: 'y', series: [{ name: 'y', values }] }],
    });
    expect(blockOf(body, 'chart').series[0]?.points).toHaveLength(24);
    expect(blockOf(body, 'chart').series[0]?.points.at(-1)?.y).toBe(values[23]);
  });
});

describe('render_answer_ui fallback text', () => {
  it('writes a plain-text version with no markdown table pipes', () => {
    const { body, outcome } = render({
      title: 'Plans',
      blocks: [
        {
          type: 'table',
          columns: ['Plan', 'Price'],
          rows: [
            ['Free', '$0'],
            ['Pro', '$20'],
          ],
        },
        { type: 'checklist', items: ['Check links'] },
        { type: 'map', title: 'Cafes', pins: [{ label: 'Blue Bottle', lat: 37.78, lng: -122.41 }] },
      ],
    });
    const text = answerUiFallbackText(body);
    expect(text).not.toContain('|');
    expect(text).toContain('Plan: Free; Price: $0');
    expect(text).toContain('- [ ] Check links');
    expect(text).toContain('https://www.google.com/maps/search/?api=1&query=Blue+Bottle');
    expect(outcome.card.fallback).toEqual({ headline: 'Plans', text });
  });

  it('tells the model what rendered and to finish the answer without duplicating the UI', () => {
    const { outcome } = render({
      blocks: [{ type: 'slider', id: 'rent', label: 'Rent', max: 10 }],
    });
    expect(outcome.content).toMatch(/^Rendered the UI below your reply: slider\./);
    expect(outcome.content).toMatch(
      /do not paste the UI rows again as a table or list, or draw the same chart/,
    );
  });
});

describe('normalizeAnswerUiInput', () => {
  it('accepts a single block passed as the whole argument', () => {
    expect(normalizeAnswerUiInput({ type: 'text', text: 'Hello' }).body?.blocks).toHaveLength(1);
  });
});
