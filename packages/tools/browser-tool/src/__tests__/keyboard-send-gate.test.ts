import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ComputerAction } from '@agiworkforce/types';

interface FakeElement {
  localName: string;
  attributes: Record<string, string>;
}

const page = vi.hoisted(() => ({
  focused: null as FakeElement | null,
  field: null as FakeElement | null,
  press: vi.fn(async () => undefined),
  fill: vi.fn(async () => undefined),
  pressOnField: vi.fn(async () => undefined),
}));

function handle(element: FakeElement) {
  const target = {
    localName: element.localName,
    getAttribute: (name: string) => element.attributes[name] ?? null,
    labels: [],
  };
  return {
    evaluate: async (
      check: (element: typeof target, arg: boolean) => boolean,
      lineBreakOnly: boolean,
    ) => check(target, lineBreakOnly),
  };
}

const composer: FakeElement = {
  localName: 'div',
  attributes: { role: 'textbox', 'aria-label': 'Message Body', contenteditable: 'true' },
};
const search: FakeElement = { localName: 'input', attributes: { type: 'search', name: 'q' } };
const textarea: FakeElement = { localName: 'textarea', attributes: { 'aria-label': 'Notes' } };

beforeEach(() => {
  vi.resetModules();
  page.focused = null;
  page.field = null;
  page.press.mockClear();
  page.fill.mockClear();
  page.pressOnField.mockClear();
  vi.doMock('../profile', async () => ({
    ...(await vi.importActual<typeof import('../profile')>('../profile')),
    openProfile: vi.fn(async () => ({
      url: () => 'https://mail.example.com/inbox',
      keyboard: { press: page.press },
      evaluateHandle: async () => ({
        asElement: () => (page.focused ? handle(page.focused) : null),
      }),
    })),
  }));
  vi.doMock('../snapshot', async () => ({
    ...(await vi.importActual<typeof import('../snapshot')>('../snapshot')),
    resolveRef: () =>
      page.field ? { ...handle(page.field), fill: page.fill, press: page.pressOnField } : undefined,
    clearSnapshotRefs: () => undefined,
  }));
});

afterEach(() => {
  vi.doUnmock('../profile');
  vi.doUnmock('../snapshot');
});

function computerAction(overrides: Partial<ComputerAction>): ComputerAction {
  return {
    id: 'action-1',
    sessionId: 'session-1',
    kind: 'press_key',
    riskLevel: 'low',
    requiresApproval: false,
    status: 'queued',
    createdAt: '2026-12-05T00:00:00.000Z',
    ...overrides,
  };
}

describe('browser-tool keyboard sends', () => {
  it.each(['Enter', 'Control+Enter', 'Meta+Enter', 'NumpadEnter'])(
    'refuses %s in a message field without approval',
    async (key) => {
      page.focused = composer;
      const { runComputerAction, KEYBOARD_SEND_REFUSAL } = await import('../index');

      const result = await runComputerAction(computerAction({ target: key }));

      expect(result.isError).toBe(true);
      expect(result.content[0]).toEqual({ type: 'text', text: KEYBOARD_SEND_REFUSAL });
      expect(page.press).not.toHaveBeenCalled();
    },
  );

  it('presses Enter in a search field without approval', async () => {
    page.focused = search;
    const { runComputerAction } = await import('../index');

    const result = await runComputerAction(computerAction({ target: 'Enter' }));

    expect(result.isError).toBeUndefined();
    expect(page.press).toHaveBeenCalledWith('Enter');
  });

  it('presses Enter in a message field once the action was approved', async () => {
    page.focused = composer;
    const { runComputerAction } = await import('../index');

    const result = await runComputerAction(
      computerAction({ target: 'Enter', requiresApproval: true, status: 'approved' }),
    );

    expect(result.isError).toBeUndefined();
    expect(page.press).toHaveBeenCalledWith('Enter');
  });

  it('refuses a direct Enter in a message field, which has no approval to show', async () => {
    page.focused = composer;
    const { runBrowserAction } = await import('../index');

    const result = await runBrowserAction({ kind: 'press', key: 'Enter' });

    expect(result.isError).toBe(true);
    expect(page.press).not.toHaveBeenCalled();
  });

  it('leaves other keys alone', async () => {
    page.focused = composer;
    const { runComputerAction } = await import('../index');

    await runComputerAction(computerAction({ target: 'Backspace' }));

    expect(page.press).toHaveBeenCalledWith('Backspace');
  });

  it('refuses type with submit into a message field before filling it', async () => {
    page.field = composer;
    const { runComputerAction } = await import('../index');

    const result = await runComputerAction(
      computerAction({ kind: 'type_text', target: 'e1', args: { text: 'hello', submit: true } }),
    );

    expect(result.isError).toBe(true);
    expect(page.fill).not.toHaveBeenCalled();
    expect(page.pressOnField).not.toHaveBeenCalled();
  });

  it('judges a typed line break as Enter, except in a native text area', async () => {
    const { runComputerAction } = await import('../index');

    page.field = composer;
    const refused = await runComputerAction(
      computerAction({ kind: 'type_text', target: 'e1', args: { text: 'hello\n' } }),
    );
    expect(refused.isError).toBe(true);
    expect(page.fill).not.toHaveBeenCalled();

    page.field = textarea;
    const typed = await runComputerAction(
      computerAction({ kind: 'type_text', target: 'e1', args: { text: 'line one\nline two' } }),
    );
    expect(typed.isError).toBeUndefined();
    expect(page.fill).toHaveBeenCalledWith('line one\nline two');
  });
});
