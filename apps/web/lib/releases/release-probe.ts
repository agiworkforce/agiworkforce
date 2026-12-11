export const RELEASE_PROBE_HEADER = 'x-release-probe';

export const NO_RELEASE_BODY = { released: false } as const;

export function isReleaseProbe(request: Request): boolean {
  return request.headers.get(RELEASE_PROBE_HEADER) === '1';
}

export function isNoReleaseBody(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<string, unknown>)['released'] === false
  );
}
