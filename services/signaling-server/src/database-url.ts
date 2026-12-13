/**
 * The pairing database address: NEON_DATABASE_URL, else DATABASE_URL. A blank
 * value counts as unset, so an env file that lists NEON_DATABASE_URL empty
 * still falls back instead of refusing to start.
 */
export function signalingDatabaseUrl(
  env: Readonly<Partial<Record<'NEON_DATABASE_URL' | 'DATABASE_URL', string>>> = process.env,
): string | undefined {
  return env['NEON_DATABASE_URL']?.trim() || env['DATABASE_URL']?.trim() || undefined;
}
