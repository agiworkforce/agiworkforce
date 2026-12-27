'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  DesktopRuntimeError,
  getHostBridge,
  type BrowserPairingState,
} from '@agiworkforce/local-runtime-contract';
import { BROWSER_PAIRING_LABELS } from '@agiworkforce/types';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import {
  stackedHeadingId,
  stackedSectionId,
} from '@/features/settings/components/StackedSettingsPane';
import type { WebSettingsPlace } from '@/features/settings/lib/web-settings-sections';
import { useDesktopHost } from '../lib/host';
import { installBrowserHost, readBrowserPairing, unpairBrowser } from '../lib/runtime-client';
import { settingsRowName } from '@/features/settings/lib/settings-rows';

const PLACE: WebSettingsPlace = 'chrome-pairing';
const INTRO =
  'Pair the Extension with this Mac and AGI can read the page you are on, click, type, open addresses, screenshot, and read the console, network and downloads, from chat. Chrome only acts on sites you allowed in the extension, one by one or all ordinary websites at once. Desktop asks before AGI first uses Chrome. After that, reading, clicking and typing can go on without another question, but a download or reading the console or network always asks.';
const WHERE_TO_PAIR = `open the menu of its side panel, choose ${BROWSER_PAIRING_LABELS.menuItem}, then ${BROWSER_PAIRING_LABELS.settingsPage}, and press ${BROWSER_PAIRING_LABELS.pair} under ${BROWSER_PAIRING_LABELS.settingsSection}`;
const HOW_TO_PAIR = `In the Extension in Chrome, ${WHERE_TO_PAIR}. Then type the code this app shows you.`;
const NO_EXTENSION = `Nothing has asked to pair yet. Install the Extension in Chrome, then ${WHERE_TO_PAIR}.`;
const HOST_MISSING =
  'The browser host is not registered, so Chrome cannot reach this app. Register it again below.';
const BRIDGE_NOT_LISTENING =
  'The local pairing bridge is not listening, so Chrome cannot reach this app. Quit and reopen Desktop.';
const LOAD_FAILED = 'The pairing state could not be read.';
const INSTALL_FAILED = 'The browser host was not registered.';
const UNPAIR_FAILED = 'The browser was not unpaired.';

const BUTTON_CLASS =
  'min-h-[32px] rounded-md border border-border px-3 py-1 text-xs text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60';
const CODE_SHOWN_BY_APP =
  'The code is in a dialog Desktop opened on this Mac. It is never shown on this page.';

function messageFor(error: unknown, fallback: string): string | null {
  if (error instanceof DesktopRuntimeError) {
    return error.code === 'cancelled' ? null : `${fallback} ${error.message}`;
  }
  return fallback;
}

/**
 * Pairing lives here rather than in the composer because it is a standing
 * relationship between this Mac and one browser: the code is shown by the app,
 * typed into Chrome, and can be withdrawn from the same row.
 */
export function BrowserPairingSection() {
  const host = useDesktopHost();
  const router = useRouter();
  const [state, setState] = useState<BrowserPairingState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmAction();

  const refresh = useCallback(async () => {
    try {
      setState(await readBrowserPairing());
      setError(null);
    } catch (cause) {
      setError(messageFor(cause, LOAD_FAILED));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!host) {
      setLoading(false);
      return undefined;
    }
    void refresh();
    const bridge = getHostBridge();
    return bridge?.onRuntimeEvent((event) => {
      if (event.kind === 'browser-pairing-changed') setState(event.state);
    });
  }, [host, refresh]);

  const onRegisterHost = useCallback(async () => {
    setBusy(true);
    try {
      await installBrowserHost();
      await refresh();
    } catch (cause) {
      setError(messageFor(cause, INSTALL_FAILED));
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  const onUnpair = useCallback(() => {
    confirm({
      title: 'Unpair this browser?',
      description:
        'Chrome stops answering this Mac and the browser host is removed, so anything running through the pairing stops. Nothing in Chrome is deleted, and you can pair again from the extension.',
      confirmLabel: 'Unpair',
      destructive: true,
      onConfirm: async () => {
        setBusy(true);
        try {
          setState(await unpairBrowser());
          setError(null);
        } catch (cause) {
          setError(messageFor(cause, UNPAIR_FAILED));
        } finally {
          setBusy(false);
        }
      },
    });
  }, [confirm]);

  if (!host) return null;

  return (
    <section
      id={stackedSectionId(PLACE)}
      className="flex scroll-mt-4 flex-col gap-2"
      aria-label={settingsRowName('chromePairing')}
    >
      <h3
        id={stackedHeadingId(PLACE)}
        tabIndex={-1}
        className="text-sm font-medium text-foreground outline-none"
      >
        {settingsRowName('chromePairing')}
      </h3>
      <p className="text-xs text-muted-foreground">{INTRO}</p>

      {loading ? <Spinner aria-label="Loading pairing state" /> : null}

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      {state?.pendingRequest ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-foreground">{HOW_TO_PAIR}</p>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {CODE_SHOWN_BY_APP}
          </p>
        </div>
      ) : null}

      {state && !state.paired && !state.pendingRequest ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-xs text-muted-foreground">{NO_EXTENSION}</p>
          <button
            type="button"
            className={BUTTON_CLASS}
            onClick={() => router.push('/chrome-extension')}
          >
            Install extension
          </button>
        </div>
      ) : null}

      {state?.paired ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-foreground" aria-live="polite">
            {state.connected ? 'Paired and answering' : 'Paired, not answering right now'}
            {state.fingerprint ? `, ${state.fingerprint}` : ''}
          </p>
          {!state.hostInstalled ? (
            <p className="text-xs text-muted-foreground">{HOST_MISSING}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={BUTTON_CLASS}
              disabled={busy}
              onClick={() => void onRegisterHost()}
            >
              Register the browser host again
            </button>
            <button type="button" className={BUTTON_CLASS} disabled={busy} onClick={onUnpair}>
              Unpair
            </button>
          </div>
        </div>
      ) : null}

      {state && !state.bridgeListening ? (
        <p role="status" className="text-xs text-muted-foreground">
          {state.unavailableReason ?? BRIDGE_NOT_LISTENING}
        </p>
      ) : null}

      {confirmDialog}
    </section>
  );
}
