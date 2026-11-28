import { getModelMetadataById, rateCardUsageLabel } from '@agiworkforce/types';

export const OTHER_USAGE_LABEL = 'Other usage';

export function usageSubjectLabel(id: string | null | undefined): string {
  if (!id) return OTHER_USAGE_LABEL;
  return rateCardUsageLabel(id) ?? getModelMetadataById(id)?.name ?? OTHER_USAGE_LABEL;
}

export function mergeRowsByLabel<T extends { label: string | null }>(
  rows: readonly T[],
  add: (into: T, row: T) => T,
): T[] {
  const merged = new Map<string, T>();
  for (const row of rows) {
    const key = row.label ?? '';
    const existing = merged.get(key);
    merged.set(key, existing ? add(existing, row) : row);
  }
  return [...merged.values()];
}
