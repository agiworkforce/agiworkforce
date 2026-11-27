'use client';

import { useId, useMemo, useState } from 'react';
import { Minus, Plus, Printer } from 'lucide-react';
import { Button, Checkbox } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import { CardExtraSections } from './CardExtras';
import { CardMarkdown } from './CardMarkdown';
import {
  parseRecipe,
  recipeBaseServings,
  scaleIngredient,
} from '@agiworkforce/unified-chat/message-format-cards';

interface RecipeCardProps {
  content: string;
}

const MIN_SERVINGS = 1;
const MAX_SERVINGS = 99;

const STEPPER_BUTTON =
  'h-8 w-8 p-0 text-[var(--chat-text-secondary)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] pointer-coarse:h-11 pointer-coarse:w-11';

function clampServings(value: number): number {
  return Math.min(MAX_SERVINGS, Math.max(MIN_SERVINGS, Math.round(value)));
}

export function RecipeCard({ content }: RecipeCardProps) {
  const recipe = useMemo(() => parseRecipe(content), [content]);
  const servingsId = useId();
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(new Set());
  const baseServings = useMemo(
    () => recipeBaseServings(recipe.servings, `${recipe.title}\n${content}`),
    [recipe.servings, recipe.title, content],
  );
  const [servings, setServings] = useState<number | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const currentServings = servings ?? recipe.targetServings ?? baseServings;
  const factor = baseServings && currentServings ? currentServings / baseServings : 1;

  const toggleIngredient = (index: number) => {
    setCheckedIngredients((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const commitServings = (value: number) => {
    setServings(clampServings(value));
    setDraft(null);
  };

  const times = [
    { label: 'Prep', value: recipe.prepTime },
    { label: 'Cook', value: recipe.cookTime },
    { label: 'Total', value: recipe.totalTime },
    { label: 'Serves', value: baseServings ? '' : recipe.servings },
  ].filter((entry) => entry.value);

  return (
    <article
      aria-labelledby={`${servingsId}-title`}
      data-testid="recipe-card"
      className="recipe-card min-w-0 overflow-hidden rounded-[var(--chat-radius-lg)] border border-[var(--chat-border-subtle)] bg-[var(--chat-bg)] print:border"
    >
      <header className="flex min-w-0 flex-col gap-1 px-5 pt-5">
        <h3
          id={`${servingsId}-title`}
          className="break-words text-lg font-semibold text-[var(--chat-text-primary)]"
        >
          {recipe.title}
        </h3>
        {recipe.description ? (
          <p className="text-sm text-[var(--chat-text-secondary)]">{recipe.description}</p>
        ) : null}
        {times.length > 0 ? (
          <p className="text-sm text-[var(--chat-text-secondary)]">
            {times.map((entry) => `${entry.label} ${entry.value}`).join(' · ')}
          </p>
        ) : null}
      </header>

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-5 pt-3 print:hidden">
        {baseServings && currentServings ? (
          <div className="flex items-center gap-1" data-testid="recipe-servings">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={STEPPER_BUTTON}
              aria-label="Fewer servings"
              aria-controls={servingsId}
              disabled={currentServings <= MIN_SERVINGS}
              onClick={() => commitServings(currentServings - 1)}
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </Button>
            <label htmlFor={servingsId} className="sr-only">
              Servings
            </label>
            <input
              id={servingsId}
              type="number"
              inputMode="numeric"
              min={MIN_SERVINGS}
              max={MAX_SERVINGS}
              value={draft ?? String(currentServings)}
              onChange={(event) => {
                const next = Number(event.target.value);
                setDraft(event.target.value);
                if (event.target.value !== '' && Number.isFinite(next) && next >= MIN_SERVINGS) {
                  setServings(clampServings(next));
                }
              }}
              onBlur={() => setDraft(null)}
              className="h-8 w-12 rounded-md border border-[var(--chat-border-subtle)] bg-transparent text-center text-sm tabular-nums text-[var(--chat-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:h-11 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={STEPPER_BUTTON}
              aria-label="More servings"
              aria-controls={servingsId}
              disabled={currentServings >= MAX_SERVINGS}
              onClick={() => commitServings(currentServings + 1)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span aria-hidden="true" className="ps-1 text-sm text-[var(--chat-text-secondary)]">
              servings
            </span>
          </div>
        ) : (
          <span />
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => window.print()}
          className={STEPPER_BUTTON}
          aria-label="Print recipe"
          title="Print recipe"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="flex min-w-0 flex-col gap-6 px-5 pb-5 pt-4 text-[var(--chat-text-primary)]">
        {recipe.ingredients.length > 0 ? (
          <section aria-labelledby={`${servingsId}-ingredients`}>
            <h4 id={`${servingsId}-ingredients`} className="mb-2 text-base font-semibold">
              Ingredients
            </h4>
            <ul className="flex flex-col gap-2">
              {recipe.ingredients.map((ingredient, index) => {
                const isChecked = checkedIngredients.has(index);
                const scaled =
                  (currentServings !== null
                    ? recipe.ingredientsByServings[currentServings]?.[index]
                    : undefined) ?? scaleIngredient(ingredient, factor);
                return (
                  <li key={`ingredient-${index}`} className="flex items-start gap-3">
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={() => toggleIngredient(index)}
                      aria-label={`Mark ${scaled.replace(/\*\*|__/g, '')} as gathered`}
                      className="mt-1"
                    />
                    <CardMarkdown
                      text={scaled}
                      className={cn(
                        'transition-colors motion-reduce:transition-none',
                        isChecked && 'text-[var(--chat-text-secondary)] line-through',
                      )}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {recipe.instructions.length > 0 ? (
          <section aria-labelledby={`${servingsId}-steps`}>
            <h4 id={`${servingsId}-steps`} className="mb-2 text-base font-semibold">
              Steps
            </h4>
            <ol className="flex flex-col gap-3">
              {recipe.instructions.map((step, index) => (
                <li key={`step-${index}`} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--chat-surface-hover)] text-sm text-[var(--chat-text-secondary)]"
                  >
                    {index + 1}
                  </span>
                  <CardMarkdown text={step} className="pt-0.5" />
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <CardExtraSections sections={recipe.extraSections} />
      </div>
    </article>
  );
}
