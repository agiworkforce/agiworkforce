import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CalculationCard } from './CalculationCard';

describe('CalculationCard derived result', () => {
  it('derives the result from the last aligned row without leaking environment tags', () => {
    const { container } = render(
      <CalculationCard content={'$$\\begin{aligned} a &= 1 + 1 \\\\ b &= 3\\end{aligned}$$'} />,
    );

    expect(container.textContent).not.toContain('\\end{aligned}');
    expect(container.textContent).not.toContain('\\begin');
    expect(screen.getByText('Result')).toBeInTheDocument();
    const result = container.querySelector('.mt-1.text-2xl');
    expect(result?.textContent).toContain('3');
  });

  it('never shows the code fences of the answer it was made from', () => {
    const { container } = render(
      <CalculationCard
        content={[
          '## Totals',
          '',
          '```python',
          'result = 1 + 2',
          '```',
          '',
          'Total: 7 apples',
        ].join('\n')}
      />,
    );

    expect(container.textContent).not.toMatch(/```|python|result = 1/);
    expect(container.querySelector('.mt-1.text-2xl')?.textContent).toContain('7');
  });

  it('draws the square-root sign of a formula, so the quadratic formula keeps its radical', () => {
    const { container } = render(
      <CalculationCard
        content={'## Roots\n\n$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$\n\nResult: 2'}
      />,
    );

    const radicals = container.querySelectorAll('.katex .sqrt');
    expect(radicals.length).toBeGreaterThan(0);
    for (const radical of radicals) {
      expect(radical.querySelector('svg path')).not.toBeNull();
    }
    expect(container.querySelector('script, [onload], [onerror]')).toBeNull();
  });

  it('keeps hostile markup out of a formula even with the drawing allowed', () => {
    const { container } = render(
      <CalculationCard
        content={'## Roots\n\n$$\\sqrt{x} <img src=x onerror=alert(1)>$$\n\nResult: 1'}
      />,
    );

    expect(container.querySelector('img[onerror], [onerror]')).toBeNull();
    expect(container.querySelector('.katex .sqrt svg path')).not.toBeNull();
  });
});

it('names the fold of the steps with the words it shows', () => {
  render(<CalculationCard content={'## Total\n\nStep 1: Add = 1 + 2\n\nResult: 3'} />);
  expect(
    screen.getByRole('button', { name: '1 intermediate step', expanded: false }),
  ).toBeVisible();
});
