import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CouncilApi } from '@agiworkforce/client-runtime';
import { ChromeCouncilError } from '../src/features/cloud-bridge/councilClient';
import { buildCouncilSheet } from '../src/features/side-panel/councilSheet';
import {
  CLOUD_CHAT_ID,
  councilConfig,
  estimateFixture,
  installCatalog,
  overviewFixture,
  PRESET_ID,
  seatFixture,
} from './fixtures/council';

beforeEach(() => {
  installCatalog();
  document.body.replaceChildren();
});

function setup(
  patch: Partial<Record<'overview' | 'estimate', () => Promise<unknown>>> = {},
  asked: { conversationId: string | null; projectId: string | null } = {
    conversationId: CLOUD_CHAT_ID,
    projectId: null,
  },
) {
  const overview = vi.fn(patch.overview ?? (async () => overviewFixture()));
  const estimate = vi.fn(patch.estimate ?? (async () => estimateFixture()));
  const use = vi.fn();
  const turnOff = vi.fn();
  const openWeb = vi.fn();
  const sheet = buildCouncilSheet({
    api: { overview, estimate } as unknown as CouncilApi,
    request: () => ({ text: 'Compare 这两个', chat: 'open chat', ...asked }),
    use,
    turnOff,
    openWeb,
  });
  document.body.appendChild(sheet.element);
  const button = (id: string) => sheet.element.querySelector<HTMLButtonElement>(`#${id}`)!;
  return { sheet, overview, estimate, use, turnOff, openWeb, button };
}

describe('setting up a council in the panel', () => {
  it('starts on Default Council and shows who takes part and the estimate before it can be used', async () => {
    const { sheet, estimate, use, button } = setup();
    sheet.open(null, null);

    await vi.waitFor(() => expect(button('sp-council-use').disabled).toBe(false));
    expect(sheet.element.querySelector<HTMLInputElement>('input:checked')!.value).toBe('default');
    expect(estimate).toHaveBeenCalledWith(
      { objectiveChars: 11, denseChars: 3, conversationId: CLOUD_CHAT_ID },
      expect.any(AbortSignal),
    );
    expect(sheet.element.textContent).toContain('Architect, Model 1');
    expect(sheet.element.querySelector('dl')!.textContent).toBe(
      'Usually4% of your weekAt most, then it stops12% of your week',
    );
    expect(sheet.element.textContent).not.toMatch(/\$|USD/);
    expect(use).not.toHaveBeenCalled();

    button('sp-council-use').click();
    expect(use).toHaveBeenCalledWith({
      id: 'default',
      name: 'Default Council',
      config: null,
      limit: null,
      counted: { objectiveChars: 11, denseChars: 3, chat: 'open chat' },
      usually: '4% of your week',
    });
    expect(sheet.element.hidden).toBe(true);
  });

  it('names the project of a chat the account does not have yet', async () => {
    const { sheet, estimate } = setup({}, { conversationId: null, projectId: PRESET_ID });
    sheet.open(null, null);
    await vi.waitFor(() =>
      expect(estimate).toHaveBeenCalledWith(
        { objectiveChars: 11, denseChars: 3, projectId: PRESET_ID },
        expect.any(AbortSignal),
      ),
    );
  });

  it('keeps the limit it stated, and says what the plan has too little left for', async () => {
    const limit = { unit: 'plan_percent', value: 12 } as const;
    const shortfall = 'The rest would be paid with your usage credits.';
    const { sheet, use, button } = setup({
      estimate: async () => estimateFixture({ suggestedLimit: limit, shortfall }),
    });
    sheet.open(null, null);
    await vi.waitFor(() => expect(button('sp-council-use').disabled).toBe(false));
    expect(sheet.element.querySelector('.sp-council-estimate')!.textContent).toContain(shortfall);
    button('sp-council-use').click();
    expect(use).toHaveBeenCalledWith(expect.objectContaining({ limit }));
  });

  it('uses a saved council as it was saved, and leaves editing to the web', async () => {
    const { sheet, estimate, use, openWeb, button } = setup();
    sheet.open(null, null);
    await vi.waitFor(() => expect(button('sp-council-use').disabled).toBe(false));

    const saved = sheet.element.querySelector<HTMLInputElement>(
      `input[value="preset:${PRESET_ID}"]`,
    )!;
    saved.click();
    expect(button('sp-council-use').disabled).toBe(true);
    await vi.waitFor(() => expect(button('sp-council-use').disabled).toBe(false));
    expect((estimate.mock.calls as unknown[][]).at(-1)![0]).toMatchObject({
      config: councilConfig,
    });
    button('sp-council-use').click();
    expect(use).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'My reviewers', config: councilConfig }),
    );

    button('sp-council-customize').click();
    expect(openWeb).toHaveBeenCalledWith('/chat?from=chrome-extension');
  });

  it('states where the council stops, whatever limit its configuration names', async () => {
    const reply = estimateFixture({
      ceiling: { planPercent: 21, credits: null },
      suggestedLimit: { unit: 'plan_percent', value: 12 },
    });
    reply.config = {
      ...councilConfig,
      limits: { ...councilConfig.limits, spend: { unit: 'plan_percent', value: 20 } },
    };
    const { sheet, use, button } = setup({ estimate: async () => reply });
    sheet.open(null, null);

    await vi.waitFor(() => expect(button('sp-council-use').disabled).toBe(false));
    expect(sheet.element.querySelector('dl')!.textContent).toBe(
      'Usually4% of your weekAt most, then it stops21% of your week',
    );
    button('sp-council-use').click();
    expect(use).toHaveBeenCalledWith(expect.objectContaining({ limit: null }));
  });

  it('says why it opened by itself, and names the start when using the council is one', async () => {
    const { sheet, button } = setup();
    sheet.open(null, null, { note: 'The limit no longer fits.', startsNow: true });
    await vi.waitFor(() => expect(button('sp-council-use').disabled).toBe(false));
    expect(sheet.element.querySelector('.sp-memory-status')!.textContent).toBe(
      'The limit no longer fits.',
    );
    expect(button('sp-council-use').textContent).toBe('Start council');
    sheet.close();

    sheet.open(null, null);
    await vi.waitFor(() => expect(button('sp-council-use').disabled).toBe(false));
    expect(sheet.element.querySelector('.sp-memory-status')!.textContent).toBe('');
    expect(button('sp-council-use').textContent).toBe('Use this council');
  });

  it('says the estimate is unavailable instead of showing a figure', async () => {
    const { sheet, button } = setup({
      estimate: async () =>
        estimateFixture({
          priced: false,
          typical: { planPercent: null, credits: null },
          ceiling: { planPercent: null, credits: null },
        }),
    });
    sheet.open(null, null);

    await vi.waitFor(() => expect(button('sp-council-use').disabled).toBe(false));
    expect(sheet.element.querySelector('.sp-council-estimate')!.textContent).toBe(
      'The estimate is unavailable because a model here has no price.',
    );
  });

  it('does not offer a council whose roles cannot be filled, and says why', async () => {
    const { sheet, button } = setup({
      estimate: async () => ({
        ...estimateFixture({}, false),
        seats: [
          seatFixture({
            model: null,
            modelName: null,
            issue: {
              code: 'no_model_available',
              message: 'No model on your plan fits this role.',
              suggestedModel: null,
              suggestedModelName: null,
            },
          }),
        ],
      }),
    });
    sheet.open(null, null);

    await vi.waitFor(() =>
      expect(sheet.element.textContent).toContain('No model on your plan fits this role.'),
    );
    expect(button('sp-council-use').disabled).toBe(true);
  });

  it('shows the server’s reason when Council is closed to the account', async () => {
    const { sheet, estimate } = setup({
      overview: async () =>
        overviewFixture({
          available: false,
          unavailable: { reason: 'turned_off', message: 'Council is turned off for your plan.' },
        }),
    });
    sheet.open(null, null);

    await vi.waitFor(() =>
      expect(sheet.element.textContent).toContain('Council is turned off for your plan.'),
    );
    expect(estimate).not.toHaveBeenCalled();
  });

  it('can be read again after a failed estimate', async () => {
    let calls = 0;
    const { sheet, button } = setup({
      estimate: async () => {
        calls += 1;
        if (calls === 1) throw new ChromeCouncilError('', 503);
        return estimateFixture();
      },
    });
    sheet.open(null, null);
    await vi.waitFor(() =>
      expect(sheet.element.textContent).toContain('The estimate could not be read.'),
    );
    expect(button('sp-council-use').disabled).toBe(true);

    sheet.element.querySelector<HTMLButtonElement>('.sp-council-estimate button')!.click();
    await vi.waitFor(() => expect(button('sp-council-use').disabled).toBe(false));
  });

  it('offers to turn Council off only while it is on', () => {
    const { sheet, turnOff, button } = setup();
    sheet.open(null, null);
    expect(button('sp-council-turn-off').hidden).toBe(true);

    sheet.open(
      {
        id: 'default',
        name: 'Default Council',
        config: null,
        limit: null,
        counted: { objectiveChars: 0, denseChars: 0, chat: '' },
        usually: null,
      },
      null,
    );
    expect(button('sp-council-turn-off').hidden).toBe(false);
    button('sp-council-turn-off').click();
    expect(turnOff).toHaveBeenCalledOnce();
  });
});
