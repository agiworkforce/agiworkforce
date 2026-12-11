import 'server-only';

import type { FlagDefinitionInput } from '@/lib/feature-flags/flag-definition';

import { field } from '../staff-actor';

const COMPARED = [
  'description',
  'killSwitch',
  'variants',
  'defaultVariant',
  'rules',
  'expiresAt',
  'maturity',
  'channel',
  'availability',
  'owner',
] as const satisfies readonly (keyof FlagDefinitionInput)[];

const VALUE_LIMIT = 1_000;

function render(name: string, value: unknown): string {
  const rendered = field(name, value);
  return rendered.length > VALUE_LIMIT ? `${rendered.slice(0, VALUE_LIMIT)}...` : rendered;
}

/**
 * The fields a flag edit changed, as the values the stored flag held and the
 * values the edit wrote. With no stored flag (a create) every field is new.
 */
export function flagFieldChanges(
  before: FlagDefinitionInput | null,
  after: FlagDefinitionInput,
): { before: string[]; after: string[] } {
  const changed = COMPARED.filter(
    (name) => before === null || JSON.stringify(before[name]) !== JSON.stringify(after[name]),
  );
  return {
    before: before === null ? [] : changed.map((name) => render(name, before[name])),
    after: changed.map((name) => render(name, after[name])),
  };
}
