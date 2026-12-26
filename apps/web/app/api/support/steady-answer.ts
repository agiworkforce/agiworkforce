/**
 * How long a signed-out request about an account takes to answer, whoever it names. Storing
 * a case takes longer than finding no account, so an answer that arrived as soon as the work
 * was done would say which addresses have one.
 */
export const STEADY_ANSWER_MS = 1_500;

/** The result of `work`, no sooner than STEADY_ANSWER_MS after it was asked for. */
export async function answerSteadily<T>(work: () => Promise<T>): Promise<T> {
  const floor = new Promise<void>((resolve) => setTimeout(resolve, STEADY_ANSWER_MS));
  try {
    return await work();
  } finally {
    await floor;
  }
}
