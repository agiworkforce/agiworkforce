/**
 * What the person has confirmed typing into a sign-in form during one turn. A confirmation belongs
 * to one field as it is now: the site, the selector, the field's own signature (its name and label)
 * and the value confirmed. After a reload the same selector can be another field or carry another
 * value, and then it is asked about again. The card names every field it unlocks, up to a bound; a
 * field it did not name stays locked and is asked about on a later call.
 */
export const MAX_IDENTIFIERS_NAMED = 8;

export interface DescribedIdentifier {
  readonly key: string;
  readonly label: string;
  readonly signature: string;
  readonly value: string;
}

/**
 * One unambiguous key: the parts are encoded as a list, so no value can run into the next part, and
 * the value is whole (never cut), so two values that start alike are two confirmations.
 */
export function identifierMemoryKey(site: string, field: DescribedIdentifier): string {
  return JSON.stringify([site, field.key, field.signature, field.value]);
}

export interface IdentifierConfirmationPlan {
  /** Fields the card must name now. */
  readonly asked: readonly DescribedIdentifier[];
  /** Fields already confirmed for this site, field and value. */
  readonly confirmed: readonly DescribedIdentifier[];
  /** Fields beyond what one card names: they stay locked. */
  readonly leftLocked: readonly DescribedIdentifier[];
}

export function planIdentifierConfirmation(
  site: string,
  identifiers: readonly DescribedIdentifier[],
  remembered: ReadonlySet<string>,
): IdentifierConfirmationPlan {
  const confirmed = identifiers.filter((field) => remembered.has(identifierMemoryKey(site, field)));
  const unasked = identifiers.filter((field) => !remembered.has(identifierMemoryKey(site, field)));
  return {
    asked: unasked.slice(0, MAX_IDENTIFIERS_NAMED),
    confirmed,
    leftLocked: unasked.slice(MAX_IDENTIFIERS_NAMED),
  };
}

export function parseDescribedIdentifiers(value: unknown): DescribedIdentifier[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((field) => {
    if (!field || typeof field !== 'object') return [];
    const record = field as Record<string, unknown>;
    if (record['identifier'] !== true || typeof record['key'] !== 'string') return [];
    return [
      {
        key: record['key'],
        label: typeof record['label'] === 'string' ? record['label'] : record['key'],
        signature: typeof record['signature'] === 'string' ? record['signature'] : '',
        value: typeof record['value'] === 'string' ? record['value'] : '',
      },
    ];
  });
}
