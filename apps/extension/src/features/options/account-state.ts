import type { ManagedCloudOwner } from '../cloud-bridge/managedCloudAuthority';

export interface OptionsAccountState {
  /** The account the page shows; null when nobody is signed in or it is not known. */
  owner: ManagedCloudOwner | null;
  unavailable: boolean;
  loading: boolean;
}

const ACCOUNT_LOOKUP_TIMEOUT_MS = 8000;

export function beginOptionsAccountRefresh(
  readOwner: () => Promise<ManagedCloudOwner | null>,
  render: (state: OptionsAccountState) => void,
  onUnavailable: () => void = () => undefined,
  timeoutMs: number = ACCOUNT_LOOKUP_TIMEOUT_MS,
): Promise<void> {
  render({ owner: null, unavailable: false, loading: true });

  let settled = false;
  const degrade = (): void => {
    if (settled) return;
    settled = true;
    onUnavailable();
    render({ owner: null, unavailable: true, loading: false });
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      degrade();
      resolve();
    }, timeoutMs);
  });

  const lookup = readOwner().then(
    (owner) => {
      if (settled) return;
      settled = true;
      render({ owner, unavailable: false, loading: false });
    },
    () => degrade(),
  );

  return Promise.race([lookup, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
