/**
 * Figures captured from a code run's display output, deduplicated by bytes.
 * When the same run also saved an image file, the saved file is the figure the
 * model chose to deliver and the captured copies only repeat it (a script that
 * calls savefig and then show emits both), so none are kept.
 */
export function executionChartsToPersist(
  pngs: readonly string[],
  options: { savedImageCount?: number } = {},
): string[] {
  if ((options.savedImageCount ?? 0) > 0) return [];
  return [...new Set(pngs.filter((png) => png.length > 0))];
}
