/** The year a page is made in. Pages are made again with every release and every revalidation. */
export function copyrightYear(now: Date = new Date()): number {
  return now.getUTCFullYear();
}
