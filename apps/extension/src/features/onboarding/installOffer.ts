export const FIRST_RUN_POPUP_PATH = 'src/first_run.html';
export const FIRST_RUN_OFFER_SHOWN_KEY = 'agi_first_run_offer_shown';

export interface InstallOfferApi {
  setPopup(details: { popup: string }): Promise<void>;
  openPopup(): Promise<void>;
}

export interface InstallOfferStore {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

/**
 * On a fresh install, opens the toolbar pop-up once to offer the side panel, as Perplexity does.
 * The pop-up is cleared again straight away, so every later toolbar click opens the panel
 * (`action.onClicked`) exactly as before; an open pop-up survives the clear. Chrome refuses
 * `openPopup` when no browser window is focused; the offer is then skipped, never retried.
 * The stored mark keeps it to once per profile even when Chrome reports `install` again for the
 * same profile (seen with an unpacked copy on a browser restart).
 */
export async function offerSidePanelOnInstall(
  api: InstallOfferApi = chrome.action,
  store: InstallOfferStore = chrome.storage.local,
): Promise<boolean> {
  try {
    if ((await store.get(FIRST_RUN_OFFER_SHOWN_KEY))[FIRST_RUN_OFFER_SHOWN_KEY] === true) {
      return false;
    }
    await store.set({ [FIRST_RUN_OFFER_SHOWN_KEY]: true });
    await api.setPopup({ popup: FIRST_RUN_POPUP_PATH });
    await api.openPopup();
    return true;
  } catch {
    return false;
  } finally {
    await api.setPopup({ popup: '' }).catch(() => undefined);
  }
}
