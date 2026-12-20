import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getPickerModelTier, listCanonicalModels } from '@agiworkforce/types';

import type { ModelCatalogueEntry } from '@/app/api/models/catalogue/route';
import { ModelCatalogue } from '../ModelCatalogue';

const premium = listCanonicalModels().find((model) => getPickerModelTier(model.id) === 'premium')!;
const standard = listCanonicalModels().find((model) => getPickerModelTier(model.id) !== 'premium')!;

function entry(model: { id: string; name: string }, admitted = true): ModelCatalogueEntry {
  return {
    id: model.id,
    displayName: model.name,
    developer: 'fixture',
    developerLabel: 'Fixture',
    family: null,
    routeCount: 1,
    isRouter: false,
    releasedOn: null,
    stage: null,
    openWeight: false,
    contextTokens: 128_000,
    maxOutputTokens: 8_192,
    priceBand: null,
    capabilities: {},
    admitted,
    temporarilyUnavailable: false,
    eventAccess: false,
    promotionEndsAt: null,
    minimumPlanLabel: admitted ? null : 'Max',
    availability: 'live',
    requiresEnvironment: null,
  } as ModelCatalogueEntry;
}

function renderCatalogue(entries: ModelCatalogueEntry[]) {
  render(
    <ModelCatalogue
      entries={entries}
      developers={[{ key: 'fixture', label: 'Fixture', admittedCount: 2, totalCount: 2 }]}
      favouriteModelIds={[]}
      recentModelIds={[]}
      selectedModelId="other-model"
      query=""
      onQueryChange={vi.fn()}
      onSelect={vi.fn()}
      onToggleFavourite={vi.fn()}
      onBack={vi.fn()}
      isEnvironmentLocked={() => ({ locked: false })}
    />,
  );
}

describe('the usage warning on More models rows', () => {
  it('marks a premium model Higher usage and describes it for screen readers', () => {
    renderCatalogue([entry(premium)]);

    const row = screen.getByRole('option', { name: new RegExp(premium.name) });
    expect(screen.getByText('Higher usage')).toBeVisible();
    expect(row).toHaveAccessibleDescription('Can use plan limits faster than other models.');
  });

  it('says nothing about usage for a model that is not premium', () => {
    renderCatalogue([entry(standard)]);

    expect(screen.queryByText('Higher usage')).toBeNull();
    expect(screen.getByRole('option', { name: new RegExp(standard.name) })).not.toHaveAttribute(
      'aria-describedby',
    );
  });
});
