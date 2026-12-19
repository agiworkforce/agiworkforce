/**
 * The sidebar model picker follows AGI Mobile's sheet (owner direction 2026-12-12): a title, a
 * Filters row with the shared quick filters, a search field, Auto alone, the models on this device,
 * and one row per provider that opens to its other models, under the heading of its trust boundary.
 *
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';
import { vscodeApiStub } from './vscodeApiStub';

function renderWebview(): string {
  return getWebviewContent(
    {
      cspSource: 'vscode-webview://mock',
      asWebviewUri: (uri: { toString(): string }) => ({
        toString: () => uri.toString().replace(/^file:/, 'https://mock'),
      }),
    } as never,
    { toString: () => 'file:///mock/extension', fsPath: '/mock/extension' } as never,
    'test-nonce-base64url-32-chars-abcdef',
    'auto',
    'medium',
    true,
    false,
    'premium',
  );
}

function boot(): { postMessage: ReturnType<typeof vi.fn> } {
  const postMessage = vi.fn();
  const parsed = new DOMParser().parseFromString(renderWebview(), 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  Object.defineProperty(globalThis, 'acquireVsCodeApi', {
    configurable: true,
    value: () => vscodeApiStub({ postMessage }),
  });
  const inline = Array.from(parsed.querySelectorAll('script')).find((s) =>
    s.textContent?.includes('acquireVsCodeApi()'),
  );
  // llm-guardrail-allow: executes repository-owned webview JavaScript in jsdom
  new Function(inline?.textContent ?? '')();
  return { postMessage };
}

const MARK = 'M0 0h24v24H0z';

const GROUPS = [
  {
    kind: 'auto',
    label: 'Recommended',
    description: 'Auto routes within your Managed Cloud plan',
    boundary: 'cloud',
    models: [
      { id: 'auto', label: 'Auto', description: 'Picks a model for each turn' },
      { id: 'auto-best', label: 'Best', description: 'Strongest model' },
    ],
  },
  {
    kind: 'local',
    label: 'On this device',
    description: 'Ollama and LM Studio stay inside the local runtime',
    boundary: 'local',
    models: [{ id: 'fixture-local', label: 'fixture-local', description: 'Ollama · On device' }],
  },
  {
    kind: 'models',
    label: 'Managed Cloud · Fixture Labs',
    description: 'Prompts are sent to AGI infrastructure under your plan',
    boundary: 'cloud',
    models: [
      {
        id: 'fixture-large',
        label: 'Fixture Large',
        description: 'Plan · Fast',
        providerKey: 'fixture-labs',
        providerLabel: 'Fixture Labs',
        filters: ['images', 'files'],
        mark: MARK,
      },
      {
        id: 'fixture-small',
        label: 'Fixture Small',
        description: 'Plan · Fastest',
        providerKey: 'fixture-labs',
        providerLabel: 'Fixture Labs',
        filters: ['instant', 'economy'],
        mark: MARK,
      },
    ],
  },
  {
    kind: 'models',
    label: 'Managed Cloud · Other Lab',
    description: 'Prompts are sent to AGI infrastructure under your plan',
    boundary: 'cloud',
    models: [
      {
        id: 'other-model',
        label: 'Other Model',
        description: 'Plan · Medium speed',
        providerKey: 'other-lab',
        providerLabel: 'Other Lab',
        filters: ['images'],
      },
    ],
  },
];

function openSheet(currentModel: string): HTMLElement {
  const popover = document.getElementById('modelPopover')!;
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { type: 'modelPickerData', payload: { groups: GROUPS, currentModel } },
    }),
  );
  return popover;
}

const rowNamed = (popover: HTMLElement, name: string) =>
  Array.from(popover.querySelectorAll<HTMLElement>('[role="menuitemradio"]')).find(
    (row) => row.querySelector('.model-sheet__label')?.textContent === name,
  );

describe('sidebar model picker sheet', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'acquireVsCodeApi');
    vi.restoreAllMocks();
  });

  it('opens with a Models title, a Filters row and a search field', () => {
    boot();
    const popover = openSheet('fixture-large');
    expect(popover.getAttribute('aria-label')).toBe('Models');
    expect(popover.querySelector('.model-sheet__title')?.textContent).toBe('Models');
    const filters = popover.querySelector('[data-focus-key="filters"]')!;
    expect(filters.getAttribute('aria-label')).toBe('Filters, All models');
    expect(filters.getAttribute('aria-expanded')).toBe('false');
    expect(popover.querySelector('input[aria-label="Search models"]')).not.toBeNull();
  });

  it('opens at its top with focus in search, not scrolled to the checked model', () => {
    boot();
    const popover = openSheet('other-model');
    const search = popover.querySelector<HTMLInputElement>('input[aria-label="Search models"]')!;
    const title = popover.querySelector('.model-sheet__title')!;
    const filters = popover.querySelector('[data-focus-key="filters"]')!;
    const checked = rowNamed(popover, 'Other Model')!;

    expect(popover.scrollTop).toBe(0);
    expect(document.activeElement).toBe(search);
    // Title, Filters and search come first, so an unscrolled sheet shows them.
    for (const head of [title, filters]) {
      expect(head.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(search.compareDocumentPosition(checked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(checked.getAttribute('aria-checked')).toBe('true');
    expect(checked.getAttribute('tabindex')).toBe('0');

    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const focused = document.activeElement as HTMLElement;
    expect(focused.getAttribute('role')).toBe('menuitemradio');
    expect(search.compareDocumentPosition(focused) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('re-renders an open sheet on a refresh post and keeps the query and focus', () => {
    boot();
    const popover = openSheet('fixture-large');
    const search = popover.querySelector<HTMLInputElement>('input[aria-label="Search models"]')!;
    search.value = 'other';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    const refreshed = GROUPS.map((group) => ({ ...group, models: [...group.models] }));
    refreshed[refreshed.length - 1]!.models.push({
      id: 'late-model',
      label: 'Other Late Model',
      description: 'Found later',
      providerKey: 'late-lab',
      providerLabel: 'Late Lab',
      filters: [],
    } as never);
    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          type: 'modelPickerData',
          payload: { groups: refreshed, currentModel: 'fixture-large', refresh: true },
        },
      }),
    );

    expect(popover.classList.contains('open')).toBe(true);
    const again = popover.querySelector<HTMLInputElement>('input[aria-label="Search models"]')!;
    expect(again.value).toBe('other');
    expect(document.activeElement).toBe(again);
    expect(rowNamed(popover, 'Other Late Model')).toBeDefined();
  });

  it('keeps a closed sheet closed when a refresh post arrives', () => {
    boot();
    const popover = openSheet('fixture-large');
    popover.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(popover.classList.contains('open')).toBe(false);

    window.dispatchEvent(
      new MessageEvent('message', {
        data: {
          type: 'modelPickerData',
          payload: { groups: GROUPS, currentModel: 'fixture-large', refresh: true },
        },
      }),
    );

    expect(popover.classList.contains('open')).toBe(false);
  });

  it('offers Auto alone and shows a saved routing choice as Auto', () => {
    boot();
    const popover = openSheet('auto-best');
    const auto = rowNamed(popover, 'Auto')!;
    expect(auto.getAttribute('aria-checked')).toBe('true');
    expect(rowNamed(popover, 'Best')).toBeUndefined();
  });

  it('keeps one row per provider and opens it to the other models', () => {
    boot();
    const popover = openSheet('fixture-large');
    expect(rowNamed(popover, 'Fixture Large')?.getAttribute('aria-checked')).toBe('true');
    expect(rowNamed(popover, 'Fixture Small')).toBeUndefined();
    expect(rowNamed(popover, 'Other Model')).toBeDefined();
    expect(popover.querySelector('.model-sheet__section-title')?.textContent).toBe(
      'On this device',
    );
    const headings = Array.from(popover.querySelectorAll('.model-sheet__section-title')).map(
      (node) => node.textContent,
    );
    expect(headings).toContain('Managed Cloud');

    // The collapsed row says how many models it holds back.
    const more = popover.querySelector<HTMLElement>(
      '[aria-label="Show 1 more Fixture Labs model"]',
    )!;
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(more.title).toBe('Show 1 more Fixture Labs model');
    more.click();
    expect(rowNamed(popover, 'Fixture Small')).toBeDefined();
    expect(
      popover
        .querySelector('[aria-label="Hide 1 more Fixture Labs model"]')
        ?.getAttribute('aria-expanded'),
    ).toBe('true');
  });

  it('draws the provider mark from the path the host sends', () => {
    boot();
    const popover = openSheet('fixture-large');
    const mark = rowNamed(popover, 'Fixture Large')!.querySelector('svg.model-sheet__mark path');
    expect(mark?.getAttribute('d')).toBe(MARK);
    expect(
      rowNamed(popover, 'Other Model')!.querySelector('.model-sheet__mark--letter'),
    ).not.toBeNull();
  });

  it('narrows the list with a quick filter chip', () => {
    boot();
    const popover = openSheet('fixture-large');
    popover.querySelector<HTMLElement>('[data-focus-key="filters"]')!.click();
    const chip = popover.querySelector<HTMLElement>('[aria-label="Instant models only"]')!;
    expect(chip.getAttribute('aria-checked')).toBe('false');
    chip.click();
    expect(popover.querySelector('[data-focus-key="filters"]')?.getAttribute('aria-label')).toBe(
      'Filters, Instant',
    );
    expect(rowNamed(popover, 'Fixture Small')).toBeDefined();
    expect(rowNamed(popover, 'Fixture Large')).toBeUndefined();
    expect(rowNamed(popover, 'Other Model')).toBeUndefined();
  });

  it('sends a character typed on a row to the search field, which filters in place', () => {
    boot();
    const popover = openSheet('fixture-large');
    const row = rowNamed(popover, 'Fixture Large')!;
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true, cancelable: true }));
    const search = popover.querySelector<HTMLInputElement>('input[aria-label="Search models"]')!;
    expect(search.value).toBe('o');
    expect(document.activeElement).toBe(search);
    expect(rowNamed(popover, 'Other Model')).toBeDefined();
    expect(rowNamed(popover, 'Fixture Small')).toBeUndefined();
  });

  it('asks the host to select a model and closes', () => {
    const { postMessage } = boot();
    const popover = openSheet('fixture-large');
    rowNamed(popover, 'Other Model')!.click();
    expect(postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'selectModel', payload: { modelId: 'other-model' } }),
    );
    expect(popover.classList.contains('open')).toBe(false);
  });
});
