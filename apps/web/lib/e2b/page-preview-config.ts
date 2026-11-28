export const PAGE_PREVIEW_LIMITS = {
  maxPages: 30,
  longestSidePx: 1400,
  maxPageBytes: 400_000,
  maxRenderedPageBytes: 3_000_000,
  maxFileBytes: 8_000_000,
  filesPerTurn: 3,
  webpQualitySteps: [80, 65, 50],
  conversionTimeoutSeconds: 25,
  commandTimeoutMs: 35_000,
  turnDeadlineMs: 40_000,
  maxSourcePixels: 8192 * 8192,
} as const;
