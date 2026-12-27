import type { UiTranslation } from '@agiworkforce/ui';

const fill = (text: string, values: Record<string, unknown> = {}) =>
  text.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );

/** The English copy, filled in, for code that takes the translator as an argument. */
export function interpolateForTest(): UiTranslation {
  return {
    t: (_key, english, values) => fill(english, values),
    plural: (_key, count, english, values) =>
      fill(count === 1 ? english.one : english.other, { ...values, count }),
  };
}
