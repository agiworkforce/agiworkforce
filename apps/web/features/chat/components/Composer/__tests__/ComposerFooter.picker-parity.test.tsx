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
  const { listCanonicalModels, getMinimumRequiredTier, PLAN_LABEL } =
    await import('@agiworkforce/types');
  const models = listCanonicalModels();
  const catalog = models.find((entry) => entry.capabilities.vision && entry.capabilities.tools);
  if (!catalog) throw new Error('catalog exposes no model with vision and tools');
  const locked = models.find((entry) => {
    if (entry.id === catalog.id) return false;
    const minimumTier = getMinimumRequiredTier(entry.id);
    return minimumTier !== null && minimumTier !== 'basic';
  });
  if (!locked) throw new Error('catalog exposes no model gated above the entry plan');
  return {
    locked: {
      id: locked.id,
      name: locked.name,
      provider: locked.provider,
      planLabel: PLAN_LABEL[getMinimumRequiredTier(locked.id)!],
    },
  };
});

const lockedFixture = registryFixtures.locked;

const sel = vi.hoisted(() => ({ id: 'fixture-primary-model' }));
const routing = vi.hoisted(() => ({ profile: 'auto' }));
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
  {
    id: 'auto',
    name: 'Auto',
    provider: 'Cloud',
    providerKey: 'managed_cloud',
    description: 'Picks a model for each message',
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
      routingProfile: routing.profile,
      setRoutingProfile: (profile: string) => {
        routing.profile = profile;
      },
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

const firstLevelRows = (dialog: HTMLElement) =>
  Array.from(dialog.querySelectorAll<HTMLElement>('[data-picker-row]'));

const moreModelsRow = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: /More models/ });

const planPageLink = (dialog: HTMLElement) =>
  within(dialog).queryByRole('button', { name: 'What each plan includes' });

describe('ComposerFooter · picker rows', () => {
  beforeEach(() => {
    sel.id = 'fixture-primary-model';
    routing.profile = 'auto';
    useRoster(BASE_MODELS);
  });

  it('opens on Auto, Fast and More models only, as fixed-height rows with the check on the chosen one', () => {
    sel.id = 'auto';
    const dialog = mountAndOpen();
    const rows = firstLevelRows(dialog);
    expect(rows.map((row) => row.getAttribute('aria-label') ?? row.textContent)).toEqual([
      'Auto',
      'Fast',
      'More models',
    ]);
    for (const row of rows) expect(row.className).toMatch(/\bh-12\b|min-h-12/);

    const auto = within(dialog).getByRole('button', { name: 'Auto' });
    expect(auto).toHaveAttribute('aria-pressed', 'true');
    expect(auto.querySelector('svg.text-primary')).not.toBeNull();
    const fast = within(dialog).getByRole('button', { name: 'Fast' });
    expect(fast).toHaveAttribute('aria-pressed', 'false');
    expect(fast.querySelector('svg.text-primary')).toBeNull();
  });

  it('gives Auto and Fast one short line each and shows no price, capability or group label', () => {
    sel.id = 'auto';
    const dialog = mountAndOpen();
    expect(within(dialog).getByText('Picks a model for each message')).toBeInTheDocument();
    expect(within(dialog).getByText('Quickest model on your plan')).toBeInTheDocument();
    for (const absent of [
      /^Recommended$/,
      /^Automatic$/,
      /^Favourites$/,
      /Instant/,
      /Economy/,
      /Best/,
    ]) {
      expect(within(dialog).queryByText(absent)).not.toBeInTheDocument();
    }
    expect(dialog.querySelector('[aria-label^="Price band"]')).toBeNull();
    expect(within(dialog).queryByRole('button', { name: 'Primary Fixture' })).toBeNull();
  });

  it('opens the catalogue from More models and names the plan on a locked row there', () => {
    const dialog = mountAndOpen();
    const more = moreModelsRow(dialog);
    expect(more).toHaveAttribute('data-picker-row');
    expect(more.className).toContain('h-12');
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

  it('carries no header and no search field, matching the reference menu', () => {
    const dialog = mountAndOpen();
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-label', 'Models');
    expect(within(dialog).queryByText('Models')).not.toBeInTheDocument();
  });

  it('opens the catalogue on the typed query instead of filtering the short list', () => {
    const dialog = mountAndOpen();
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();

    // One character is all the short list handles: it opens the catalogue and
    // the catalogue's own autofocused field takes the rest of the typing.
    fireEvent.keyDown(dialog, { key: 'S' });

    const search = within(dialog).getByRole('textbox', { name: 'Search models' });
    expect(search).toHaveValue('S');
    expect(within(dialog).queryByRole('button', { name: /More models/ })).not.toBeInTheDocument();
  });
});

describe('ComposerFooter · picker query reset', () => {
  beforeEach(() => {
    sel.id = 'fixture-primary-model';
    routing.profile = 'auto';
    useRoster(BASE_MODELS);
  });

  it('clears the typed query and closes the catalogue when the picker closes', () => {
    render(<ComposerFooter />);
    let dialog = openPicker();
    fireEvent.keyDown(dialog, { key: 'S' });
    expect(within(dialog).getByRole('textbox', { name: 'Search models' })).toHaveValue('S');

    // Escape unwinds the catalogue, then the panel; Tab would cycle inside the
    // dialog rather than close it, which is the contract.
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Models' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Models' })).not.toBeInTheDocument();

    dialog = openPicker();
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(moreModelsRow(dialog)).toBeInTheDocument();
  });
});

describe('ComposerFooter · picker keyboard', () => {
  beforeEach(() => {
    sel.id = 'fixture-primary-model';
    useRoster(BASE_MODELS);
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(EMPTY_FREE_CATALOGUE)));
  });

  afterEach(() => vi.unstubAllGlobals());

  it('focuses the first row on open, walks Auto, Fast and More models, and closes on Escape', async () => {
    const dialog = mountAndOpen();
    const [auto, fast, more] = firstLevelRows(dialog);

    await waitFor(() => expect(document.activeElement).toBe(auto));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(fast);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(more);
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(fast);
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(document.activeElement).toBe(more);
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(auto);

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
    billing.tier = 'ultra';
  });

  it('keeps a coming soon row non-selectable in the catalogue', () => {
    useRoster([BASE_MODELS[0]!, BASE_MODELS[1]!, COMING_SOON_MODEL, BASE_MODELS[2]!]);
    const dialog = mountAndOpen();
    fireEvent.click(moreModelsRow(dialog));
    const comingSoon = within(dialog).getByRole('option', { name: /Coming Soon Fixture/ });
    expect(comingSoon).toBeDisabled();
    expect(comingSoon).toHaveTextContent('Coming soon');
  });
});

describe('ComposerFooter · picker placement', () => {
  const realInnerHeight = window.innerHeight;
  const realRect = HTMLElement.prototype.getBoundingClientRect;

  const rectOf = (top: number, bottom: number, width: number) =>
    ({
      top,
      bottom,
      width,
      height: bottom - top,
      left: 0,
      right: width,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;

  const placeComposer = (
    viewportHeight: number,
    card: [number, number],
    trigger: [number, number],
  ) => {
    window.innerHeight = viewportHeight;
    HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
      if (this.id === 'chat-composer') return rectOf(card[0], card[1], 700);
      if (this.getAttribute('aria-label')?.endsWith(', change model')) {
        return rectOf(trigger[0], trigger[1], 120);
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
    routing.profile = 'auto';
    useRoster(BASE_MODELS);
  });

  afterEach(() => {
    window.innerHeight = realInnerHeight;
    HTMLElement.prototype.getBoundingClientRect = realRect;
    document.getElementById('chat-composer')?.remove();
  });

  it('opens below a composer sitting high on the page and caps the menu to the room under it', () => {
    placeComposer(600, [120, 200], [160, 192]);
    const dialog = mountAndOpen();
    expect(dialog).toHaveAttribute('data-picker-side', 'bottom');
    expect(dialog.style.getPropertyValue('--picker-max-height')).toBe('376px');
    expect(dialog.style.getPropertyValue('--picker-shift')).toBe('10px');
  });

  it('opens above a bottom-docked composer, clear of the card, within the room above it', () => {
    placeComposer(600, [480, 560], [520, 552]);
    const dialog = mountAndOpen();
    expect(dialog).toHaveAttribute('data-picker-side', 'top');
    expect(dialog.style.getPropertyValue('--picker-max-height')).toBe('456px');
    expect(dialog.style.getPropertyValue('--picker-shift')).toBe('-42px');
  });

  it('never lets the menu run past the room on the side it chose', () => {
    placeComposer(400, [150, 230], [190, 222]);
    const dialog = mountAndOpen();
    const side = dialog.getAttribute('data-picker-side');
    const maxHeight = parseFloat(dialog.style.getPropertyValue('--picker-max-height'));
    const room = side === 'top' ? 150 - 8 - 16 : 400 - 230 - 8 - 16;
    expect(maxHeight).toBeLessThanOrEqual(room);
    expect(maxHeight).toBe(Math.max(150 - 24, 400 - 230 - 24));
  });
});

// Regression for desktop VQ-3: the picker is capped at the room beside the
// composer, so on a long list the chosen row and the way into More models both
// sat below an unmarked fold.
describe('ComposerFooter · picker on a list taller than its room', () => {
  const original = HTMLElement.prototype.scrollIntoView;

  beforeEach(() => {
    sel.id = 'fixture-primary-model';
    routing.profile = 'auto';
    useRoster(BASE_MODELS);
  });

  afterEach(() => {
    HTMLElement.prototype.scrollIntoView = original;
  });

  it('keeps More models pinned outside the scrolling list', () => {
    const dialog = mountAndOpen();
    const row = moreModelsRow(dialog);
    const list = within(dialog).getByRole('button', { name: 'Auto' }).closest('.overflow-y-auto');

    expect(list).not.toBeNull();
    expect(list).not.toContainElement(row);
    expect(row.closest('.shrink-0')).not.toBeNull();
  });

  it('scrolls the chosen row into view when the picker opens', () => {
    sel.id = 'auto';
    const scrollIntoView = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollIntoView;

    const dialog = mountAndOpen();

    const selected = within(dialog).getByRole('button', { name: 'Auto' });
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.contexts).toContain(selected);
  });
});
