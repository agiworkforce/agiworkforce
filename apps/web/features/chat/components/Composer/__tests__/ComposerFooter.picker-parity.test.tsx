import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
type ScanModule0 = typeof import('@shared/config/llm');
type ScanModule1 = typeof import('@agiworkforce/ui');
type ScanModule2 = typeof import('zustand/middleware');

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => '/chat',
  useSearchParams: () => new URLSearchParams(),
}));
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const registryFixtures = await vi.hoisted(async () => {
  const { listCanonicalModels, getMinimumRequiredTier, getPickerModelTier, PLAN_LABEL } =
    await import('@agiworkforce/types');
  const models = listCanonicalModels();
  const catalog = models.find((entry) => entry.capabilities.vision && entry.capabilities.tools);
  if (!catalog) throw new Error('catalog exposes no model with vision and tools');
  const locked = models.find((entry) => {
    if (entry.id === catalog.id) return false;
    const minimumTier = getMinimumRequiredTier(entry.id);
    return minimumTier !== null && minimumTier !== 'free';
  });
  if (!locked) throw new Error('catalog exposes no model gated above the entry plan');
  const topPlan = models.find(
    (entry) =>
      entry.id !== locked.id && getMinimumRequiredTier(entry.id) === 'max' && !entry.newUntil,
  );
  if (!topPlan) throw new Error('catalog exposes no model gated to the top plan');
  const newModel = models.find((entry) => entry.id !== locked.id && entry.newUntil);
  if (!newModel?.newUntil) throw new Error('catalog marks no model as new');
  const highUsage = models.find(
    (entry) => entry.id !== locked.id && getPickerModelTier(entry.id) === 'premium',
  );
  if (!highUsage) throw new Error('catalog exposes no premium model');
  return {
    highUsage: { id: highUsage.id, name: highUsage.name, provider: highUsage.provider },
    newModel: {
      id: newModel.id,
      name: newModel.name,
      provider: newModel.provider,
      newUntil: newModel.newUntil,
    },
    topPlan: {
      id: topPlan.id,
      name: topPlan.name,
      provider: topPlan.provider,
      planLabel: PLAN_LABEL.max,
    },
    catalog: { id: catalog.id, name: catalog.name, provider: catalog.provider },
    locked: {
      id: locked.id,
      name: locked.name,
      provider: locked.provider,
      planLabel: PLAN_LABEL[getMinimumRequiredTier(locked.id)!],
    },
  };
});

const catalogFixture = registryFixtures.catalog;
const lockedFixture = registryFixtures.locked;

const sel = vi.hoisted(() => ({ id: 'fixture-primary-model' }));
const billing = vi.hoisted(() => ({ tier: 'ultra' }));

const BASE_MODELS = vi.hoisted(() => [
  {
    id: 'fixture-primary-model',
    name: 'Primary Fixture',
    provider: 'OpenAI',
    providerKey: 'openai',
    description: 'Balanced for everyday work',
  },
  {
    id: 'fixture-secondary-model',
    name: 'Secondary Fixture',
    provider: 'Anthropic',
    providerKey: 'anthropic',
    description: '',
  },
  {
    id: registryFixtures.locked.id,
    name: registryFixtures.locked.name,
    provider: registryFixtures.locked.provider,
    providerKey: registryFixtures.locked.provider,
    description: 'Needs a bigger plan',
  },
]);

const COMING_SOON_MODEL = vi.hoisted(() => ({
  id: 'fixture-coming-soon',
  name: 'Coming Soon Fixture',
  provider: 'OpenAI',
  providerKey: 'openai',
  description: 'Announced',
  availability: 'coming_soon',
}));

const MODELS = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock('@shared/stores/model-store', () => ({
  useModelStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      selectedModelId: sel.id,
      setSelectedModelId: (id: string) => {
        sel.id = id;
      },
      getSelectedModel: () => MODELS.find((m) => m['id'] === sel.id) ?? MODELS[0],
    }),
  AVAILABLE_MODELS: MODELS,
  findSelectableModel: (id: string) =>
    MODELS.find((model) => model['id'] === id && model['availability'] !== 'coming_soon') ?? null,
  isSelectableModelId: (id: string) =>
    MODELS.some((model) => model['id'] === id && model['availability'] !== 'coming_soon'),
}));

vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: unknown) => unknown) =>
    selector({
      subscription: { tier: billing.tier },
      initialized: true,
      isLoading: false,
      error: null,
    }),
}));

vi.mock('@shared/config/llm', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  isModelAllowedForTier: (modelId: string) => modelId !== registryFixtures.locked.id,
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => {
  const actual = await importOriginal<ScanModule1>();
  const { createContext, useContext, cloneElement } = await import('react');
  const PopoverContext = createContext<{ open: boolean; onOpenChange: (o: boolean) => void }>({
    open: false,
    onOpenChange: () => undefined,
  });
  return {
    ...actual,
    Popover: ({
      children,
      open,
      onOpenChange,
    }: {
      children: React.ReactNode;
      open: boolean;
      onOpenChange: (o: boolean) => void;
    }) => (
      <PopoverContext.Provider value={{ open, onOpenChange }}>{children}</PopoverContext.Provider>
    ),
    PopoverTrigger: ({ children }: { children: React.ReactElement<{ onClick?: () => void }> }) => {
      const ctx = useContext(PopoverContext);
      return cloneElement(children, { onClick: () => ctx.onOpenChange(!ctx.open) });
    },
    PopoverContent: ({
      children,
      ref,
      onCloseAutoFocus: _onCloseAutoFocus,
      align: _align,
      sideOffset: _sideOffset,
      collisionPadding: _collisionPadding,
      ...props
    }: React.HTMLAttributes<HTMLDivElement> & {
      children: React.ReactNode;
      ref?: React.Ref<HTMLDivElement>;
      onCloseAutoFocus?: unknown;
      align?: unknown;
      sideOffset?: unknown;
      collisionPadding?: unknown;
    }) => {
      const ctx = useContext(PopoverContext);
      return ctx.open ? (
        <div role="dialog" data-testid="popover-content" ref={ref} {...props}>
          {children}
        </div>
      ) : null;
    },
  };
});

vi.mock('@features/chat/lib/use-model-catalogue', () => ({
  useModelCatalogue: () => ({
    status: 'ready',
    entries: MODELS.map((model) => ({
      id: model['id'],
      displayName: model['name'],
      provider: model['providerKey'],
      providerLabel: model['providerKey'],
      developer: model['providerKey'],
      developerLabel: model['providerKey'],
      routes: [],
      family: null,
      isRouter: false,
      releasedOn: null,
      stage: null,
      openWeight: false,
      contextTokens: null,
      maxOutputTokens: null,
      inputPerMillion: 0,
      outputPerMillion: 0,
      priceBand: null,
      capabilities: {},
      admitted: model['id'] !== registryFixtures.locked.id,
      minimumPlanLabel:
        model['id'] === registryFixtures.locked.id ? registryFixtures.locked.planLabel : null,
      availability: model['availability'] ?? 'live',
      requiresEnvironment: null,
    })),
    developers: [{ key: 'openai', label: 'openai', admittedCount: 1, totalCount: 1 }],
    count: MODELS.length,
    planLabel: 'Ultra',
  }),
}));

vi.mock('@features/chat/lib/use-model-favourites', () => ({
  useModelFavourites: () => ({ favouriteModelIds: [], toggleFavourite: vi.fn() }),
}));

vi.mock('zustand/middleware', async () => {
  const actual = await vi.importActual<ScanModule2>('zustand/middleware');
  return { ...actual, persist: (config: (set: unknown) => unknown) => config };
});

import { MODEL_PICKER_GUIDANCE } from '@agiworkforce/unified-chat/model-picker';
import { ComposerFooter } from '../ComposerFooter';

const EMPTY_FREE_CATALOGUE = {
  issuer: 'Fixture Cloud',
  observedOn: '2026-10-01',
  evidenceUrl: 'https://provider.example/free',
  reportedEligible: 0,
  reportedUnavailable: 0,
  models: [],
};

const useRoster = (models: Record<string, unknown>[]) => {
  MODELS.splice(0, MODELS.length, ...models);
};

const openPicker = () => {
  fireEvent.click(screen.getByRole('button', { name: /, change model$/ }));
  return screen.getByRole('dialog', { name: 'Models' });
};

const mountAndOpen = () => {
  render(<ComposerFooter />);
  return openPicker();
};

// A provider's line shows its lead model; the rest open under its chevron.
const openAllLines = (dialog: HTMLElement) => {
  for (const more of within(dialog).queryAllByRole('button', { name: /^More from / })) {
    fireEvent.click(more);
  }
  return dialog;
};

const modelRows = (dialog: HTMLElement) =>
  within(dialog)
    .getAllByRole('button')
    .filter((button) => button.hasAttribute('aria-pressed'));

const allModelsRow = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: /^All models/ });

const planPageLink = (dialog: HTMLElement) =>
  within(dialog).queryByRole('button', { name: 'What each plan includes' });

describe('ComposerFooter · picker rows', () => {
  beforeEach(() => {
    sel.id = 'fixture-primary-model';
    useRoster(BASE_MODELS);
  });

  it('renders every model as a fixed-height two-line row with the check on the selected one', () => {
    const dialog = mountAndOpen();
    const rows = modelRows(dialog);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    for (const row of rows) {
      expect(row).toHaveAttribute('data-picker-row');
      expect(row.className).toContain('h-12');
    }

    const selected = within(dialog).getByRole('button', { name: 'Primary Fixture' });
    expect(selected).toHaveAttribute('aria-pressed', 'true');
    expect(within(selected).getByText('Primary Fixture')).toBeInTheDocument();
    expect(
      Object.values(MODEL_PICKER_GUIDANCE).some((phrase) => within(selected).queryByText(phrase)),
    ).toBe(true);
    expect(selected.querySelector('svg.text-primary')).not.toBeNull();

    const other = within(dialog).getByRole('button', { name: 'Secondary Fixture' });
    expect(other).toHaveAttribute('aria-pressed', 'false');
    expect(other.querySelector('svg.text-primary')).toBeNull();
  });

  it('gives a model with no catalog description the same profile phrase', () => {
    const dialog = mountAndOpen();
    const row = within(dialog).getByRole('button', { name: 'Secondary Fixture' });
    const guidance = row.querySelector('span.text-muted-foreground')?.textContent ?? '';
    expect(Object.values(MODEL_PICKER_GUIDANCE)).toContain(guidance);
  });

  it('keeps catalog capabilities in the row description for screen readers only', () => {
    useRoster([
      ...BASE_MODELS,
      {
        id: catalogFixture.id,
        name: catalogFixture.name,
        provider: catalogFixture.provider,
        providerKey: catalogFixture.provider,
        description: 'catalog fixture',
      },
    ]);
    const dialog = openAllLines(mountAndOpen());
    const row = within(dialog).getByRole('button', {
      name: (accessibleName) => accessibleName.startsWith(catalogFixture.name),
    });
    const descriptionId = row.getAttribute('aria-describedby');
    expect(descriptionId).toBeTruthy();
    const description = document.getElementById(descriptionId!)!;
    expect(description.textContent).toMatch(/Vision/);
    expect(description.textContent).toMatch(/Tools/);
    expect(within(row).queryByText('Vision')).not.toBeInTheDocument();
    expect(within(row).queryByText('Tools')).not.toBeInTheDocument();
  });

  it('tells a screen reader about higher usage on a name-only row', () => {
    const model = registryFixtures.highUsage;
    useRoster([...BASE_MODELS, { ...model, providerKey: model.provider, description: '' }]);
    const dialog = openAllLines(mountAndOpen());
    const row = within(dialog).getByRole('button', {
      name: (name) => name.startsWith(model.name),
    });

    expect(within(row).getByText('Higher usage').closest('.sr-only')).not.toBeNull();
    expect(row).toHaveAccessibleDescription(/Can use plan limits faster than other models/);
    expect(row).toHaveClass('h-12');
    const current = within(dialog).getByRole('button', { name: 'Primary Fixture' });
    expect(within(current).queryByText('Higher usage')).not.toBeInTheDocument();
  });

  it('marks a model the top plan unlocks with that plan and leaves others plain', () => {
    const topPlan = registryFixtures.topPlan;
    useRoster([
      ...BASE_MODELS,
      {
        id: topPlan.id,
        name: topPlan.name,
        provider: topPlan.provider,
        providerKey: topPlan.provider,
        description: 'top plan fixture',
      },
    ]);
    const dialog = openAllLines(mountAndOpen());
    const row = within(dialog).getByRole('button', {
      name: `${topPlan.name} - ${topPlan.planLabel}`,
    });
    expect(within(row).getByTestId('model-plan-badge')).toHaveTextContent(topPlan.planLabel);
    const plain = within(dialog).getByRole('button', { name: 'Primary Fixture' });
    expect(within(plain).queryByTestId('model-plan-badge')).toBeNull();
  });

  describe('new badge', () => {
    const newModel = registryFixtures.newModel;
    const rosterWithNewModel = [
      ...BASE_MODELS,
      {
        id: newModel.id,
        name: newModel.name,
        provider: newModel.provider,
        providerKey: newModel.provider,
        description: 'new model fixture',
      },
    ];
    const newModelRow = (dialog: HTMLElement) => {
      const row = modelRows(dialog).find((button) =>
        (button.getAttribute('aria-label') ?? '').startsWith(newModel.name),
      );
      if (!row) throw new Error(`no picker row for ${newModel.name}`);
      return row;
    };

    afterEach(() => {
      vi.useRealTimers();
    });

    it('marks a model the catalog lists as new through its last new day', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(`${newModel.newUntil}T23:00:00Z`));
      useRoster(rosterWithNewModel);
      const dialog = openAllLines(mountAndOpen());
      const row = newModelRow(dialog);
      expect(within(row).getByTestId('model-new-badge')).toHaveTextContent('New');
      expect(row.getAttribute('aria-label')).toContain(' - New');
      const plain = within(dialog).getByRole('button', { name: 'Primary Fixture' });
      expect(within(plain).queryByTestId('model-new-badge')).toBeNull();
    });

    it('drops the badge the day after the catalog date', () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const dayAfter = new Date(`${newModel.newUntil}T00:00:00Z`);
      dayAfter.setUTCDate(dayAfter.getUTCDate() + 1);
      vi.setSystemTime(dayAfter);
      useRoster(rosterWithNewModel);
      const dialog = openAllLines(mountAndOpen());
      expect(within(newModelRow(dialog)).queryByTestId('model-new-badge')).toBeNull();
    });
  });

  it('opens the catalogue from All models and names the plan on a locked row there', () => {
    const dialog = mountAndOpen();
    const more = allModelsRow(dialog);
    expect(more).toHaveAttribute('data-picker-row');
    expect(more.className).toContain('h-12');
    expect(more).toHaveTextContent(String(BASE_MODELS.length));
    expect(
      within(dialog).queryByRole('option', { name: new RegExp(lockedFixture.name) }),
    ).not.toBeInTheDocument();

    fireEvent.click(more);
    expect(within(dialog).getByRole('textbox', { name: 'Search models' })).toBeInTheDocument();
    const locked = within(dialog).getByRole('option', { name: new RegExp(lockedFixture.name) });
    expect(locked).toHaveTextContent(`Upgrade to use · ${lockedFixture.planLabel}`);
    expect(locked.className).toContain('h-12');
    expect(within(locked).getByText(/^Upgrade to use/).className).toContain('max-sm:sr-only');
  });

  it('opens with a title, a close button, a search field and collapsed filters, as on AGI Mobile', () => {
    const dialog = mountAndOpen();
    expect(dialog).toHaveAttribute('aria-label', 'Models');
    expect(within(dialog).getByRole('heading', { name: 'Models' })).toBeInTheDocument();
    expect(within(dialog).getByRole('searchbox', { name: 'Search models' })).toHaveValue('');
    const filters = within(dialog).getByRole('button', { name: 'Filters: none' });
    expect(filters).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(filters);
    expect(within(dialog).getByRole('group', { name: 'Filter models' })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close model picker' }));
    expect(screen.queryByRole('dialog', { name: 'Models' })).not.toBeInTheDocument();
  });

  it('narrows the list in place on a typed query', () => {
    const dialog = mountAndOpen();

    fireEvent.keyDown(dialog, { key: 'S' });

    const search = within(dialog).getByRole('searchbox', { name: 'Search models' });
    expect(search).toHaveValue('S');
    expect(search).toHaveFocus();
    expect(within(dialog).getByText('Matching S')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Secondary Fixture' })).toBeInTheDocument();
  });

  it('puts one guidance phrase per routing profile on a row, not the catalog tagline', () => {
    const dialog = mountAndOpen();
    const phrases = new Set<string>(Object.values(MODEL_PICKER_GUIDANCE));
    for (const row of modelRows(dialog)) {
      const guidance = row.querySelector('span.text-muted-foreground')?.textContent ?? '';
      expect(phrases.has(guidance)).toBe(true);
    }
    expect(within(dialog).queryByText('Balanced for everyday work')).not.toBeInTheDocument();
  });

  it('drops the capability glyph row from short list rows', () => {
    useRoster([
      ...BASE_MODELS,
      {
        id: catalogFixture.id,
        name: catalogFixture.name,
        provider: catalogFixture.provider,
        providerKey: catalogFixture.provider,
        description: 'catalog fixture',
      },
    ]);
    const dialog = openAllLines(mountAndOpen());
    const row = within(dialog).getByRole('button', {
      name: (accessibleName) => accessibleName.startsWith(catalogFixture.name),
    });
    expect(within(row).queryByLabelText(/^Vision$/)).not.toBeInTheDocument();
    expect(row.querySelector('[aria-label^="Price band"]')).not.toBeNull();
  });
});

describe('ComposerFooter · picker query reset', () => {
  beforeEach(() => {
    sel.id = 'fixture-primary-model';
    useRoster(BASE_MODELS);
  });

  it('clears the typed query when the picker closes', () => {
    render(<ComposerFooter />);
    let dialog = openPicker();
    fireEvent.keyDown(dialog, { key: 'S' });
    expect(within(dialog).getByRole('searchbox', { name: 'Search models' })).toHaveValue('S');

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Models' })).not.toBeInTheDocument();

    dialog = openPicker();
    expect(within(dialog).getByRole('searchbox', { name: 'Search models' })).toHaveValue('');
    expect(allModelsRow(dialog)).toBeInTheDocument();
  });
});

describe('ComposerFooter · picker keyboard', () => {
  beforeEach(() => {
    sel.id = 'fixture-primary-model';
    useRoster(BASE_MODELS);
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(EMPTY_FREE_CATALOGUE)));
  });

  afterEach(() => vi.unstubAllGlobals());

  it('focuses the first row on open, walks every menu item with the arrow keys, and closes on Escape', async () => {
    const dialog = mountAndOpen();
    const items = within(dialog)
      .getAllByRole('button')
      .filter((button) => button.hasAttribute('data-picker-row'));
    const filters = within(dialog).getByRole('button', { name: 'Filters: none' });
    const freeSection = within(dialog).getByRole('button', { name: 'Free models' });
    expect(items[0]).toBe(filters);

    await waitFor(() => expect(document.activeElement).toBe(freeSection));
    const start = items.indexOf(freeSection);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[start + 1]);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(freeSection);
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement).toBe(allModelsRow(dialog));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(filters);

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Models' })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /, change model$/ }));
  });

  it('shows no plan offer to a plan that has no plan to move to by itself', () => {
    useRoster([BASE_MODELS[0]!, BASE_MODELS[1]!, COMING_SOON_MODEL, BASE_MODELS[2]!]);
    for (const tier of ['ultra', 'enterprise', 'team']) {
      billing.tier = tier;
      const dialog = mountAndOpen();
      expect(planPageLink(dialog), tier).toBeNull();
      cleanup();
    }
    billing.tier = 'premium';
    expect(planPageLink(mountAndOpen())).not.toBeNull();
    billing.tier = 'ultra';
  });

  it('keeps a coming soon row non-selectable in the catalogue', () => {
    useRoster([BASE_MODELS[0]!, BASE_MODELS[1]!, COMING_SOON_MODEL, BASE_MODELS[2]!]);
    const dialog = mountAndOpen();
    fireEvent.click(allModelsRow(dialog));
    const comingSoon = within(dialog).getByRole('option', { name: /Coming Soon Fixture/ });
    expect(comingSoon).toBeDisabled();
    expect(comingSoon).toHaveTextContent('Coming soon');
  });
});

describe('ComposerFooter · picker placement', () => {
  const realInnerHeight = window.innerHeight;
  const realInnerWidth = window.innerWidth;
  const realRect = HTMLElement.prototype.getBoundingClientRect;

  const rectOf = (top: number, bottom: number, width: number, left = 0) =>
    ({
      top,
      bottom,
      width,
      height: bottom - top,
      left,
      right: left + width,
      x: left,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;

  const placeComposer = (
    viewportHeight: number,
    card: [number, number],
    trigger: [number, number],
    triggerLeft = 0,
  ) => {
    window.innerHeight = viewportHeight;
    HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
      if (this.id === 'chat-composer') return rectOf(card[0], card[1], 700);
      if (this.getAttribute('aria-label')?.endsWith(', change model')) {
        return rectOf(trigger[0], trigger[1], 120, triggerLeft);
      }
      return rectOf(0, 0, 0);
    };
    const cardElement = document.createElement('div');
    cardElement.id = 'chat-composer';
    document.body.appendChild(cardElement);
    return cardElement;
  };

  beforeEach(() => {
    sel.id = 'fixture-primary-model';
    useRoster(BASE_MODELS);
  });

  afterEach(() => {
    window.innerHeight = realInnerHeight;
    window.innerWidth = realInnerWidth;
    HTMLElement.prototype.getBoundingClientRect = realRect;
    document.getElementById('chat-composer')?.remove();
  });

  it('opens below a composer sitting high on the page and caps the menu to the room under it', () => {
    placeComposer(700, [120, 200], [160, 192]);
    const dialog = mountAndOpen();
    expect(dialog).toHaveAttribute('data-picker-side', 'bottom');
    expect(dialog.style.getPropertyValue('--picker-max-height')).toBe('476px');
    expect(dialog.style.getPropertyValue('--picker-shift')).toBe('10px');
  });

  it('opens above a bottom-docked composer, clear of the card, within the room above it', () => {
    placeComposer(600, [480, 560], [520, 552]);
    const dialog = mountAndOpen();
    expect(dialog).toHaveAttribute('data-picker-side', 'top');
    expect(dialog.style.getPropertyValue('--picker-max-height')).toBe('456px');
    expect(dialog.style.getPropertyValue('--picker-shift')).toBe('-42px');
  });

  it.each([
    { triggerLeft: 912, side: 'left', maxWidth: '890px' },
    { triggerLeft: 40, side: 'right', maxWidth: '1098px' },
  ])(
    'opens to the $side of its trigger, as high as the list needs, when the composer sits in the middle of the page',
    ({ triggerLeft, side, maxWidth }) => {
      window.innerWidth = 1280;
      placeComposer(800, [343, 453], [408, 440], triggerLeft);
      const dialog = mountAndOpen();
      expect(dialog).toHaveAttribute('data-picker-side', side);
      expect(dialog.style.getPropertyValue('--picker-max-height')).toBe('544px');
      expect(dialog.style.getPropertyValue('--picker-shift')).toBe('0px');
      expect(dialog.style.maxWidth).toBe(maxWidth);
    },
  );

  it('stays inside a page that is lower than the menu', () => {
    placeComposer(400, [150, 230], [190, 222], 700);
    const dialog = mountAndOpen();
    expect(dialog.style.getPropertyValue('--picker-max-height')).toBe('368px');
  });
});

// Regression for desktop VQ-3: the picker is capped at the room beside the
// composer, so on a long list the chosen row and the way into All models both
// sat below an unmarked fold.
describe('ComposerFooter · picker on a list taller than its room', () => {
  const original = HTMLElement.prototype.scrollIntoView;

  beforeEach(() => {
    sel.id = 'fixture-primary-model';
    useRoster(BASE_MODELS);
  });

  afterEach(() => {
    HTMLElement.prototype.scrollIntoView = original;
  });

  it('keeps All models pinned outside the scrolling list', () => {
    const dialog = mountAndOpen();
    const row = allModelsRow(dialog);
    const list = within(dialog)
      .getByRole('button', { name: 'Primary Fixture' })
      .closest('.overflow-y-auto');

    expect(list).not.toBeNull();
    expect(list).not.toContainElement(row);
    expect(row.closest('.shrink-0')).not.toBeNull();
  });

  it('scrolls the chosen row into view when the picker opens', () => {
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;

    const dialog = mountAndOpen();

    const selected = within(dialog).getByRole('button', { name: 'Primary Fixture' });
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts).toContain(selected);
  });
});
