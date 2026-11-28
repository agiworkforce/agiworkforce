export const DURABLE_STEP_LIVENESS_FRAME = ': step-alive\n\n';

export type PacedStepChunk<T> =
  { readonly kind: 'chunk'; readonly value: T } | { readonly kind: 'beat' };

export async function* withStepLiveness<T>(
  source: AsyncIterable<T>,
  intervalMs: number,
): AsyncGenerator<PacedStepChunk<T>, void> {
  const iterator = source[Symbol.asyncIterator]();
  let pending: Promise<IteratorResult<T>> | undefined;
  try {
    for (;;) {
      pending ??= iterator.next();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const beat = new Promise<'beat'>((resolve) => {
        timer = setTimeout(() => resolve('beat'), intervalMs);
      });
      const outcome = await Promise.race([pending, beat]).finally(() => clearTimeout(timer));
      if (outcome === 'beat') {
        yield { kind: 'beat' };
        continue;
      }
      pending = undefined;
      if (outcome.done) return;
      yield { kind: 'chunk', value: outcome.value };
    }
  } finally {
    if (pending) {
      void pending.then(() => iterator.return?.()).catch(() => undefined);
    } else {
      await iterator.return?.();
    }
  }
}
