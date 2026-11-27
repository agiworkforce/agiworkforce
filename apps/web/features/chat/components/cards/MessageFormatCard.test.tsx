import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

import { detectCardType } from '@agiworkforce/unified-chat/message-format';
import { MessageFormatCard } from './MessageFormatCard';
import { RecipeCard } from './RecipeCard';

const RECIPE_WITH_NOTES = `# Banana Bread

Prep time: 15 min
Servings: 8

## Ingredients
- 3 ripe bananas
- 2 cups flour

## Instructions
1. Mash the bananas.
2. Bake at 350F for 50 minutes.

## Notes
- Overripe bananas give the best flavour.
- Freezes for up to three months.
`;

describe('detectCardType', () => {
  it('recognises a structured recipe', () => {
    expect(detectCardType(RECIPE_WITH_NOTES)).toBe('recipe');
  });

  it('leaves ordinary prose alone', () => {
    expect(
      detectCardType(
        'Sure, I can help with that. There are a few approaches worth considering here, ' +
          'and the right one depends on how much traffic you expect.',
      ),
    ).toBeNull();
  });

  it('ignores content too short to have structure', () => {
    expect(detectCardType('## Ingredients')).toBeNull();
  });

  it('does not offer a steps view for a numbered list that is not a procedure', () => {
    const answer = [
      'Siddhartha, here are the five steps:',
      '',
      '1. **Profile the table.** Get the total rows, distinct order count, and null customer count.',
      '2. **Investigate the duplicates.** Find the repeated order ids and compare the full rows.',
      '3. **Investigate the null customer ids.** Check whether any of the rows are among the duplicates.',
      '4. **Check related data and impact.** Verify that customer values exist in the customers table.',
      '5. **Fix, validate and prevent.** Fix in a backup or transaction, then add constraints.',
    ].join('\n');

    expect(detectCardType(answer)).toBeNull();
  });

  it('offers a steps view for an explicit procedure', () => {
    const answer = [
      '## How to reset a stuck migration',
      '',
      'Step 1. Stop the writers.',
      'Step 2. Record the current row counts.',
      'Step 3. Re-run the migration inside a transaction.',
    ].join('\n');

    expect(detectCardType(answer)).toBe('steps');
  });
});

describe('RecipeCard content preservation', () => {
  it('renders trailing sections instead of dropping them', () => {
    render(<RecipeCard content={RECIPE_WITH_NOTES} />);

    expect(screen.getByText('Notes')).toBeInTheDocument();
    expect(screen.getByText(/Overripe bananas give the best flavour/)).toBeInTheDocument();
    expect(screen.getByText(/Freezes for up to three months/)).toBeInTheDocument();
  });

  it('still renders the recognised sections', () => {
    render(<RecipeCard content={RECIPE_WITH_NOTES} />);
    expect(screen.getByText('3 ripe bananas')).toBeInTheDocument();
    expect(screen.getByText(/Mash the bananas/)).toBeInTheDocument();
  });
});

const FRIED_RICE = [
  '## Vegetable Fried Rice',
  '',
  'A quick weeknight fried rice.',
  '',
  '## Ingredients',
  '',
  '| Ingredient | 2 people | 6 people |',
  '| --- | --- | --- |',
  '| Cooked jasmine rice, chilled | 3 cups | 9 cups |',
  '| Frozen peas | ½ cup | 1½ cups |',
  '| Fresh ginger, grated | 1 tsp | 1 tbsp |',
  '| White pepper | ¼ tsp | ¾ tsp |',
  '| Salt | to taste | to taste |',
  '',
  '## Method',
  '',
  '1. **Fry the rice.** Push the vegetables to the side and add the rest of the oil.',
  '2. **Finish.** Stir in the peas.',
  '   - Taste before adding salt.',
  '',
  'Serve hot.',
  '',
  '## Tips for the 6-serving batch',
  '',
  '- **Cook in 2–3 batches.** A crowded pan steams the rice.',
].join('\n');

const STEPS_ANSWER = [
  '## How to reset a stuck migration',
  '',
  'Step 1. Stop the writers.',
  'Step 2. Record the current row counts.',
  'Step 3. Re-run the migration inside a transaction.',
].join('\n');

describe('MessageFormatCard', () => {
  it('shows a recipe as its card in place of the text, with the text one click away', () => {
    render(
      <MessageFormatCard content={RECIPE_WITH_NOTES} cardType="recipe">
        <pre data-testid="original">{RECIPE_WITH_NOTES}</pre>
      </MessageFormatCard>,
    );

    expect(screen.getByTestId('recipe-card')).toBeInTheDocument();
    expect(screen.queryByTestId('original')).toBeNull();
    expect(screen.getByRole('button', { name: 'Recipe' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Text' }));
    expect(screen.getByTestId('original')).toHaveTextContent('Overripe bananas');
    expect(screen.queryByTestId('recipe-card')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Recipe' }));
    expect(screen.getByTestId('recipe-card')).toBeInTheDocument();
    expect(screen.queryByTestId('original')).toBeNull();
  });

  it('keeps a heuristic card as an addition under the answer for other kinds', () => {
    render(
      <MessageFormatCard content={STEPS_ANSWER} cardType="steps">
        <pre data-testid="original">{STEPS_ANSWER}</pre>
      </MessageFormatCard>,
    );

    expect(screen.getByTestId('original')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /view as steps/i }));
    expect(screen.getByTestId('original')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /hide steps view/i }));
    expect(screen.getByTestId('original')).toBeInTheDocument();
  });
});

describe('RecipeCard from a two-batch answer', () => {
  it('renders inline markdown instead of printing the asterisks', () => {
    const { container } = render(<RecipeCard content={FRIED_RICE} />);

    expect(container.textContent).not.toContain('**');
    expect(screen.getByText('Fry the rice.').tagName).toBe('STRONG');
    expect(screen.getByText('Cook in 2–3 batches.').tagName).toBe('STRONG');
    expect(screen.getByRole('heading', { name: 'Tips for the 6-serving batch' })).toBeVisible();
  });

  it('starts at the larger batch the answer scaled to and reads quantities as a cook would', () => {
    render(<RecipeCard content={FRIED_RICE} />);

    expect(screen.getByLabelText('Servings')).toHaveValue(6);
    expect(screen.getByText('9 cups Cooked jasmine rice, chilled')).toBeInTheDocument();
    expect(screen.getByText('1½ cups Frozen peas')).toBeInTheDocument();
    expect(screen.getByText('1 tbsp Fresh ginger, grated')).toBeInTheDocument();
    expect(screen.getByText('¾ tsp White pepper')).toBeInTheDocument();
    expect(screen.getByText('Salt, to taste')).toBeInTheDocument();
  });

  it('rescales every quantity live from the stepper and the typed value', () => {
    render(<RecipeCard content={FRIED_RICE} />);

    fireEvent.click(screen.getByRole('button', { name: 'Fewer servings' }));
    expect(screen.getByLabelText('Servings')).toHaveValue(5);
    expect(screen.getByText('7½ cups Cooked jasmine rice, chilled')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Servings'), { target: { value: '2' } });
    expect(screen.getByText('3 cups Cooked jasmine rice, chilled')).toBeInTheDocument();
    expect(screen.getByText('½ cup Frozen peas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fewer servings' })).toBeEnabled();

    expect(screen.getByText('1 tsp Fresh ginger, grated')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'More servings' }));
    expect(screen.getByText('4½ cups Cooked jasmine rice, chilled')).toBeInTheDocument();
  });

  it('keeps a nested note inside its step and a closing line out of the steps', () => {
    render(<RecipeCard content={FRIED_RICE} />);

    const steps = within(
      screen.getByRole('heading', { name: 'Steps' }).parentElement!,
    ).getAllByRole('listitem');
    expect(steps.filter((item) => item.parentElement?.tagName === 'OL')).toHaveLength(2);
    expect(steps[1]).toHaveTextContent('Taste before adding salt.');
    expect(screen.getByText('Serve hot.')).toBeInTheDocument();
    expect(
      within(screen.getByRole('heading', { name: 'Steps' }).parentElement!).queryByText(
        'Serve hot.',
      ),
    ).toBeNull();
  });

  it('lists the ingredients as a checklist', () => {
    render(<RecipeCard content={FRIED_RICE} />);

    const box = screen.getByRole('checkbox', { name: /Mark 9 cups Cooked jasmine rice/ });
    fireEvent.click(box);
    expect(box).toBeChecked();
  });
});

describe('message format classification', () => {
  it('classifies a general answer carrying display math as a calculation', () => {
    // Not a bug report about detection so much as the reason the default
    // matters: this specimen is a renderer test, not a calculation.
    const specimen = [
      '# Heading',
      '',
      'Body with **bold** and a [link](https://example.com).',
      '',
      '$$E = mc^2$$',
      '',
      '$$\\int_0^1 x^2 dx = \\frac{1}{3}$$',
      '',
      '| a | b |',
      '| - | - |',
      '| 1 | 2 |',
    ].join('\n');

    expect(detectCardType(specimen)).toBe('calculation');
  });
});
