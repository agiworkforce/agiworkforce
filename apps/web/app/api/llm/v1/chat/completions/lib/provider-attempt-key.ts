const PROVIDER_ATTEMPT_KEY = /^provider:(\d+)(?::(\d+))?$/;

/** The receipt key of one provider attempt of one step; the first attempt keeps the bare step key. */
export function providerAttemptOperationKey(step: number, attempt: number): string {
  return attempt === 0 ? `provider:${step}` : `provider:${step}:${attempt}`;
}

/** The step and attempt a provider receipt key names, or `null` for any other key. */
export function parseProviderAttemptOperationKey(
  operationKey: string,
): { step: number; attempt: number } | null {
  const match = PROVIDER_ATTEMPT_KEY.exec(operationKey);
  if (!match?.[1]) return null;
  return { step: Number(match[1]), attempt: match[2] === undefined ? 0 : Number(match[2]) };
}
