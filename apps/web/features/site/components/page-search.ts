const PAGE_SEARCH_EVENT = 'agi:page-search';

/**
 * A page with its own search, such as the documentation, answers the header's
 * Search button and its keys. True when it did, and the site search stays shut.
 */
export function pageSearchAnswered(): boolean {
  return !window.dispatchEvent(new CustomEvent(PAGE_SEARCH_EVENT, { cancelable: true }));
}

export function answerPageSearch(open: () => void): () => void {
  const answer = (event: Event) => {
    event.preventDefault();
    open();
  };
  window.addEventListener(PAGE_SEARCH_EVENT, answer);
  return () => window.removeEventListener(PAGE_SEARCH_EVENT, answer);
}
