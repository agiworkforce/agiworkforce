const CSRF_REJECTED = 'CSRF_VALIDATION_FAILED';

export function isCsrfRejectionBody(body: unknown): boolean {
  return (
    typeof body === 'object' && body !== null && (body as { code?: unknown }).code === CSRF_REJECTED
  );
}

/**
 * A token minted for an earlier session is refused before anything runs, so the
 * caller may clear it and send the same request once more.
 */
export async function isCsrfRejection(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  return isCsrfRejectionBody(
    await response
      .clone()
      .json()
      .catch(() => null),
  );
}
