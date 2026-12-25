import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CostCalculator, type CalculatorModel } from './CostCalculator';

const model = (
  id: string,
  inputCost: number,
  outputCost: number,
  contextWindow = 1_000_000,
): CalculatorModel => ({
  id,
  name: id,
  developer: 'Developer',
  developerId: 'developer',
  price: { inputCost, outputCost, cachedInputCost: null },
  longPromptTiers: [],
  contextWindow,
});

const MODELS = [model('Dear', 8, 40), model('Cheap', 0.1, 0.5), model('Small', 0.05, 0.1, 10_000)];
const PLAN = { label: 'Premium', monthlyUsd: 20 };

const rows = () =>
  screen
    .getAllByRole('rowheader')
    .map((header) => header.closest('tr')?.getAttribute('data-row') ?? '');

describe('CostCalculator', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ranks models by monthly cost and sets the plan price among them', () => {
    render(<CostCalculator models={MODELS} plan={PLAN} />);
    expect(rows()).toEqual(['Small', 'Cheap', 'plan', 'Dear']);
    expect(screen.getByRole('row', { name: /^Dear/ })).toHaveTextContent('$28.80');
    expect(screen.getByRole('row', { name: /^Premium plan/ })).toHaveTextContent('$20.00');
  });

  it('reranks as the numbers change and sets aside a model the prompt does not fit', () => {
    render(<CostCalculator models={MODELS} plan={PLAN} />);
    fireEvent.change(screen.getByLabelText('Requests per month'), { target: { value: '60,000' } });
    expect(rows()).toEqual(['Small', 'plan', 'Cheap', 'Dear']);
    fireEvent.change(screen.getByLabelText('Input tokens per request'), {
      target: { value: '20000' },
    });
    expect(rows().at(-1)).toBe('Small');
    expect(screen.getByText('Prompt is too long for this model')).toBeInTheDocument();
  });

  it('fills the inputs from an example and says which one is in use', () => {
    render(<CostCalculator models={MODELS} plan={PLAN} />);
    const example = screen.getByRole('button', { name: 'Coding agent' });
    expect(example).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(example);
    expect(example).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Input tokens per request')).toHaveValue('60,000');
  });

  it('shows what it counted when a number is over the limit or not a number', () => {
    render(<CostCalculator models={MODELS} plan={PLAN} />);
    const share = screen.getByLabelText('Input served from cache, percent');
    fireEvent.change(share, { target: { value: '250' } });
    fireEvent.blur(share);
    expect(share).toHaveValue('100');
    const requests = screen.getByLabelText('Requests per month');
    fireEvent.change(requests, { target: { value: 'many' } });
    fireEvent.blur(requests);
    expect(requests).toHaveValue('0');
  });
});
