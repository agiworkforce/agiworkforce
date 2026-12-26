/** Waits for `work` to settle, but no longer than `budgetMs`. */
export function settledWithin(work: Promise<void>, budgetMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, budgetMs);
    void work.finally(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}
