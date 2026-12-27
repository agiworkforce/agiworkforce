export function parseRetryAfter(
  headers: Headers | Record<string, string | string[] | undefined> | undefined | null,
): number | undefined {
  if (!headers) return undefined;
  const read = (name: string, titled: string): string | null | undefined => {
    if (typeof (headers as Headers).get === 'function') return (headers as Headers).get(name);
    const rec = headers as Record<string, string | string[] | undefined>;
    const v = rec[name] ?? rec[titled];
    return Array.isArray(v) ? v[0] : v;
  };
  const raw = read('retry-after', 'Retry-After');
  if (!raw) {
    // OpenAI and Azure can name the wait in milliseconds only. Rounded up, since
    // asking again early is a request the provider already refused.
    const millis = read('retry-after-ms', 'Retry-After-Ms')?.trim() ?? '';
    return /^\d+(\.\d+)?$/.test(millis) ? Math.ceil(Number(millis) / 1000) : undefined;
  }
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    const n = Number.parseInt(trimmed, 10);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  }
  if (/^[+-]?\d/.test(trimmed)) return undefined;
  const target = Date.parse(trimmed);
  if (Number.isNaN(target)) return undefined;
  const delta = Math.floor((target - Date.now()) / 1000);
  return delta > 0 ? delta : 0;
}

export function parseRetryAfterFromError(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const e = err as {
    headers?: Headers | Record<string, string | string[] | undefined>;
    response?: { headers?: Headers | Record<string, string | string[] | undefined> };
  };
  return parseRetryAfter(e.headers ?? e.response?.headers ?? null);
}
