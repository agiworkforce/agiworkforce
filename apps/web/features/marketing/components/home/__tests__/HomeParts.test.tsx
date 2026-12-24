import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { HomeHero } from '../HomeSections';
import { ModelBench, type BenchGroup } from '../ModelBench';
import { SurfaceTabs } from '../SurfaceTabs';

vi.mock('../../HeroSymbol', () => ({ HeroSymbol: () => <span>Symbol</span> }));

const model = (id: string, inputCost: number, contextWindow: number) => ({
  id,
  name: `Model ${id}`,
  developer: `Maker of ${id}`,
  contextWindow,
  inputCost,
  outputCost: inputCost * 5,
  reads: 'text and images',
  plans: `Plan for ${id}`,
});

const GROUPS: readonly BenchGroup[] = [
  { id: 'low', label: 'Everyday', models: [model('a', 0.1, 128_000)] },
  { id: 'high', label: 'Flagship', models: [model('b', 10, 1_000_000)] },
];

describe('the landing hero', () => {
  it('shows one visible heading, what the product is and what to do next', () => {
    render(
      <HomeHero
        title="One AI workspace."
        lede="Run each request where it belongs."
        note="Free to start."
        actions={[
          { href: '/chat', label: 'Try it free' },
          { href: '/pricing', label: 'See plans' },
        ]}
      >
        <p>Bench</p>
      </HomeHero>,
    );
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('One AI workspace.');
    expect(heading).not.toHaveClass('sr-only');
    expect(screen.getByRole('link', { name: 'Try it free' })).toHaveAttribute('href', '/chat');
    expect(screen.getByText('Free to start.')).toBeVisible();
  });
});

describe('the model bench', () => {
  it('reads out the chosen model, and a new choice replaces every reading', async () => {
    render(<ModelBench groups={GROUPS} initialId="a" />);
    expect(screen.getByText('Model a', { selector: 'p' })).toBeVisible();
    expect(screen.getByText('128K tokens')).toBeVisible();
    expect(screen.getByText('$0.10')).toBeVisible();

    await userEvent.click(screen.getByRole('radio', { name: 'Model b' }));

    expect(screen.getByRole('radio', { name: 'Model b' })).toBeChecked();
    expect(screen.getByText('Model b', { selector: 'p' })).toBeVisible();
    expect(screen.getByText('1M tokens')).toBeVisible();
    expect(screen.getByText('$10.00')).toBeVisible();
    expect(screen.getByText('Included in: Plan for b')).toBeVisible();
    expect(screen.queryByText('$0.10')).toBeNull();
  });

  it('falls back to a model it has when the starting one has left the catalog', () => {
    render(<ModelBench groups={GROUPS} initialId="retired" />);
    expect(screen.getByRole('radio', { name: 'Model a' })).toBeChecked();
  });

  it('names the choice for a screen reader and answers the arrow keys', async () => {
    render(<ModelBench groups={GROUPS} initialId="a" />);
    expect(
      screen.getByRole('group', { name: 'Choose a model to see its limits and price' }),
    ).toBeVisible();
    screen.getByRole('radio', { name: 'Model a' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: 'Model b' })).toBeChecked();
  });
});

describe('the app tabs', () => {
  const item = (id: string) => ({
    id,
    name: `App ${id}`,
    tagline: `Tagline ${id}`,
    body: `Body ${id}`,
    capabilities: [`Capability ${id}`],
    platforms: 'Browser',
    status: 'Available now',
    href: `/${id}`,
    visual: <span>Picture {id}</span>,
  });

  it('keeps every panel in the document and shows only the chosen one', async () => {
    const { container } = render(<SurfaceTabs label="Apps" items={[item('one'), item('two')]} />);
    expect(container).toHaveTextContent('Body two');
    expect(screen.getByText('Body one')).toBeVisible();
    expect(screen.getByText('Body two')).not.toBeVisible();

    await userEvent.click(screen.getByRole('tab', { name: /App two/ }));

    expect(screen.getByText('Body one')).not.toBeVisible();
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('Body two')).toBeVisible();
    expect(within(panel).getByRole('link', { name: 'About App two' })).toHaveAttribute(
      'href',
      '/two',
    );
  });
});
