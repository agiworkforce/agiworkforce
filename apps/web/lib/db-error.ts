const UNREACHABLE_CODES: ReadonlySet<string> = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  // PostgreSQL: cannot_connect_now, and the connection exceptions.
  '57P03',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
]);

/** What Neon answers once a project has used its month. */
const COMPUTE_SPENT = /exceeded the compute time quota/iu;

function codeOf(error: Error): string {
  return (error as NodeJS.ErrnoException).code ?? '';
}

export function isDbUnavailableError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.message.includes('fetch failed') || COMPUTE_SPENT.test(error.message)) return true;
  if (UNREACHABLE_CODES.has(codeOf(error))) return true;
  const cause = (error as Error & { cause?: unknown }).cause;
  return cause instanceof Error && UNREACHABLE_CODES.has(codeOf(cause));
}
