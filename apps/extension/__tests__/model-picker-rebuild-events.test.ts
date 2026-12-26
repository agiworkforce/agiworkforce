import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHAT_MODEL_TYPES,
  PROVIDERS_IN_ORDER,
  getDefaultAutoRoutingProfile,
  getModelReasoning,
  getModelsForTierAndSurface,
  getProviderDisplayLabel,
  isAutoModeModelId,
  MODEL_PICKER_FILTER_IDS,
  MODEL_PICKER_FILTER_LABEL,
  modelMatchesPickerFilters,
} from '@agiworkforce/types';
import {
  buildManagedModelPickerMenu,
  buildManagedModelPickerView,
  canUseManagedQuickRouting,
  filterManagedModelOptions,
  type ManagedModelPickerOption,
} from '../src/features/cloud-bridge/managedModelPicker';
import { el } from '../src/features/side-panel/dom';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/side_panel.ts'),
  'utf8',
);
const program = ts.createSourceFile('side_panel.ts', source, ts.ScriptTarget.Latest, true);
let renderer: ts.FunctionDeclaration | undefined;
let optionRow: ts.FunctionDeclaration | undefined;
let outsideClick: ts.CallExpression | undefined;
function findMountedPicker(node: ts.Node): void {
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'renderModelDropdown') renderer = node;
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'pickerOptionRow') optionRow = node;
  if (
    ts.isCallExpression(node) &&
    node.expression.getText(program) === 'document.addEventListener' &&
    ts.isStringLiteral(node.arguments[0]!) &&
    node.arguments[0].text === 'click' &&
    node.arguments[1]?.getText(program).includes('modelSelectorWrap')
  )
    outsideClick = node;
  ts.forEachChild(node, findMountedPicker);
}
findMountedPicker(program);
if (!renderer || !outsideClick || !optionRow)
  throw new Error('Production model picker event handlers were not found');
const rendererSource = renderer.getText(program);
const optionRowSource = optionRow.getText(program);
const outsideClickSource = outsideClick.getText(program);
const cleanup: Array<() => void> = [];

function harness() {
  const wrap = el('div');
  const trigger = el('button', { 'aria-expanded': 'true', class: 'open' });
  const dropdown = el('div', { class: 'open' });
  wrap.append(trigger, dropdown);
  document.body.append(wrap);
  const profile = getDefaultAutoRoutingProfile();
  const access = {
    subscriptionTier: 'max',
    allowedAutoModes: [profile.id],
    modelIds: getModelsForTierAndSurface('max', 'chrome/managed-chat', {
      modelTypes: [...CHAT_MODEL_TYPES],
    }).map((model) => model.id),
  };
  const makeRow = (option: ManagedModelPickerOption): HTMLElement =>
    el('button', { class: 'sp-model-option', 'data-model': option.value }, option.label);
  const doc = {
    addEventListener: (type: string, listener: EventListener) => {
      document.addEventListener(type, listener);
      cleanup.push(() => document.removeEventListener(type, listener));
    },
  };
  const dependencies = {
    _ctx: { selectedModel: profile.id, quickMode: false, thinkingEnabled: false },
    newChatModelSelection: 'auto',
    DEFAULT_MODEL_STORAGE_KEY: 'agi_default_model',
    modelSelectorWrap: wrap,
    modelSelectorBtn: trigger,
    modelDropdownEl: dropdown,
    managedModelAccess: access,
    buildManagedModelPickerMenu,
    buildManagedModelPickerView,
    filterManagedModelOptions,
    canUseManagedQuickRouting,
    getModelReasoning,
    isAutoModeModelId,
    isAutoModelSelection: (selection: string) =>
      selection === 'auto' || isAutoModeModelId(selection),
    buildAutoMark: (className: string) => el('img', { class: className, alt: '' }),
    PROVIDERS_IN_ORDER,
    UNKNOWN_PROVIDER_KEY: 'unknown-provider',
    modelGroupHeading: getProviderDisplayLabel,
    buildModelOptionRow: makeRow,
    clearChildren: (element: HTMLElement) => element.replaceChildren(),
    closeModelDropdown: () => {
      dropdown.classList.remove('open');
      trigger.setAttribute('aria-expanded', 'false');
    },
    MODEL_PICKER_FILTER_IDS,
    MODEL_PICKER_FILTER_LABEL,
    modelMatchesPickerFilters,
    openModelLines: new Set<string>(),
    CSS: { escape: (value: string) => value },
    X: null,
    Search: null,
    Zap: null,
    DollarSign: null,
    Eye: null,
    FileText: null,
    ChevronDown: null,
    Clock: null,
    appendEffortSection: vi.fn(),
    appendToggleRow: vi.fn(),
    appendWorkModeRow: vi.fn(),
    appendResearchRow: vi.fn(),
    applyQuickMode: vi.fn(),
    el,
    renderIcon: () => el('span'),
    t: (key: string) => key,
    chrome: { storage: { local: { set: async () => {} } } },
    document: doc,
  };
  const compiled = ts.transpileModule(
    `let modelSearchQuery = ''; let modelPickerFilters = []; let pickerSection = modelDropdownEl;
    let expandedPickerOption = null;
    ${optionRowSource}\n${rendererSource}\n${outsideClickSource};
    renderModelDropdown(); return { filters: () => modelPickerFilters };`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
  );
  // llm-guardrail-allow: executes repository-owned browser code inside this isolated test fixture.
  const api = new Function(...Object.keys(dependencies), compiled.outputText)(
    ...Object.values(dependencies),
  ) as { filters(): string[] };
  const openFilters = () =>
    dropdown
      .querySelector<HTMLButtonElement>('.sp-picker-option-row[data-option="filters"]')!
      .click();
  const chip = (index: number) =>
    dropdown.querySelectorAll<HTMLButtonElement>('.sp-picker-chip')[index]!;
  return { wrap, trigger, dropdown, chip, openFilters, api };
}

afterEach(() => {
  for (const remove of cleanup.splice(0)) remove();
  document.body.replaceChildren();
});

describe('mounted model picker rebuild events', () => {
  it('stays open when a filter chip rebuilds the sheet under the click', () => {
    const test = harness();
    test.openFilters();
    expect(test.dropdown.classList.contains('open')).toBe(true);
    const original = test.chip(2);
    let targetWasDetached = false;
    const observer = (event: MouseEvent): void => {
      if (event.target === original) targetWasDetached = !original.isConnected;
    };
    document.addEventListener('click', observer);
    original.click();
    document.removeEventListener('click', observer);

    expect(targetWasDetached).toBe(true);
    expect(test.api.filters()).toEqual(['images']);
    expect(test.dropdown.classList.contains('open')).toBe(true);
    expect(test.trigger.getAttribute('aria-expanded')).toBe('true');
    expect(test.chip(2).getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the search text, its focus and the open sheet through a rebuild', () => {
    const test = harness();
    const search = test.dropdown.querySelector<HTMLInputElement>('#sp-model-search')!;
    search.value = 'Claude';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    expect(search.isConnected).toBe(false);
    expect(test.dropdown.classList.contains('open')).toBe(true);
    const replacement = test.dropdown.querySelector<HTMLInputElement>('#sp-model-search')!;
    expect(replacement.value).toBe('Claude');
    expect(document.activeElement).toBe(replacement);
    expect(test.dropdown.querySelectorAll('[data-model]').length).toBeGreaterThan(0);
  });

  it('closes from its close button and from a click outside the sheet', () => {
    const test = harness();
    test.dropdown.querySelector<HTMLButtonElement>('.sp-picker-close')!.click();
    expect(test.dropdown.classList.contains('open')).toBe(false);

    const again = harness();
    const outside = el('button');
    document.body.append(outside);
    outside.click();
    expect(again.dropdown.classList.contains('open')).toBe(false);
    expect(again.trigger.getAttribute('aria-expanded')).toBe('false');
  });
});
