/**
 * The share of a usage window still left, unrounded. A window is used up only
 * at 100: rounding 99.9 up called a limit reached while the server still
 * answered turns.
 */
export function usagePercentRemaining(usedPercentage: number): number {
  const used = Number.isFinite(usedPercentage) ? usedPercentage : 0;
  return 100 - Math.min(100, Math.max(0, used));
}
