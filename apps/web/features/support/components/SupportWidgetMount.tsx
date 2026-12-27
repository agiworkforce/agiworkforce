'use client';

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { usePathname } from 'next/navigation';
import { SUPPORT_CONVERSATION_ACCESS_PARAM } from '@agiworkforce/cloud-contracts/support';
import { useSupportSignedIn } from '../hooks/useSupportSignedIn';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import {
  closeSupportMessenger,
  onBeforeMessengerAccountForgotten,
  openSupportMessenger,
  useMessengerAccountEpoch,
  useMessengerState,
} from '../lib/messenger-store';
import { SupportLauncher } from './SupportLauncher';
import { SupportMessenger } from './SupportMessenger';
import { MESSENGER_SHEET_QUERY } from '../lib/layout';
import styles from './Messenger.module.css';

/** The email link's query parameter naming the conversation to open (agreed with desk). */
export const SUPPORT_CONVERSATION_LINK_PARAM = 'conversation';
const COARSE_QUERY = '(pointer: coarse)';

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(query);
    setMatches(media.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setMatches(event.matches);
    };
    media.addEventListener('change', onChange);
    return () => {
      media.removeEventListener('change', onChange);
    };
  }, [query]);
  return matches;
}

/** The visible height on a phone, which shrinks when the keyboard opens. */
function useVisualViewportHeight(enabled: boolean): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !viewport) {
      setHeight(null);
      return;
    }
    const update = () => {
      setHeight(viewport.height);
    };
    update();
    viewport.addEventListener('resize', update);
    return () => {
      viewport.removeEventListener('resize', update);
    };
  }, [enabled]);
  return height;
}

/** What a widget that held keyboard focus leaves for the one that replaces it. */
interface FocusLeftBehind {
  /** The last control outside the widget that held focus: where a close returns it. */
  returnTo: HTMLElement | null;
}

function SupportWidget({
  launcher,
  nonce,
  focusLeftBehind,
}: {
  launcher: boolean;
  nonce: string;
  focusLeftBehind: RefObject<FocusLeftBehind | null>;
}) {
  const pathname = usePathname();
  const { open, view, request, sessionEnded } = useMessengerState();
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const panelId = useId();
  const reducedMotion = usePrefersReducedMotion();
  const narrow = useMediaQuery(MESSENGER_SHEET_QUERY);
  const coarsePointer = useMediaQuery(COARSE_QUERY);
  const viewportHeight = useVisualViewportHeight(open && narrow);
  const { signedIn, recheck } = useSupportSignedIn(open);
  // An email link's token opens one conversation only; any other stays the owner's.
  const [access, setAccess] = useState<{ conversationId: string; token: string } | null>(null);
  const accessToken =
    access && view.kind === 'conversation' && view.conversationId === access.conversationId
      ? access.token
      : null;

  // An email link opens its conversation. Its access token travels in the
  // fragment, which never reaches a server log or a Referer; it is kept in
  // memory only and both are cleared from the address bar.
  useEffect(() => {
    const url = new URL(window.location.href);
    const conversationId = url.searchParams.get(SUPPORT_CONVERSATION_LINK_PARAM);
    if (!conversationId) return;
    const token = new URLSearchParams(url.hash.replace(/^#/u, '')).get(
      SUPPORT_CONVERSATION_ACCESS_PARAM,
    );
    if (token) setAccess({ conversationId, token });
    url.searchParams.delete(SUPPORT_CONVERSATION_LINK_PARAM);
    url.searchParams.delete(SUPPORT_CONVERSATION_ACCESS_PARAM);
    url.hash = '';
    window.history.replaceState(window.history.state, '', url.toString());
    openSupportMessenger({ conversationId });
  }, [pathname]);

  // Where focus goes back on close: the last control outside the messenger that
  // held focus. Opened from a menu, the item that was clicked is gone by then,
  // and the menu has already handed focus back to its trigger.
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const remember = (target: EventTarget | null) => {
      if (target instanceof HTMLElement && target !== document.body) {
        if (!rootRef.current?.contains(target)) returnFocusRef.current = target;
      }
    };
    remember(document.activeElement);
    const onFocusIn = (event: FocusEvent) => {
      remember(event.target);
    };
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
    };
  }, []);

  const close = useCallback(() => {
    closeSupportMessenger();
    const target = launcher ? launcherRef.current : returnFocusRef.current;
    if (target?.isConnected) target.focus();
  }, [launcher]);

  // An account change rebuilds this widget and closes the messenger without `close()`. Focus
  // that sat in the widget would be dropped with its nodes, so the widget that is leaving
  // notes it, and the one that replaces it puts focus where a close would have.
  useEffect(
    () =>
      onBeforeMessengerAccountForgotten(() => {
        const active = document.activeElement;
        focusLeftBehind.current =
          active instanceof HTMLElement && rootRef.current?.contains(active)
            ? { returnTo: returnFocusRef.current }
            : null;
      }),
    [focusLeftBehind],
  );
  useLayoutEffect(() => {
    const left = focusLeftBehind.current;
    focusLeftBehind.current = null;
    if (!left) return;
    const target = launcher ? launcherRef.current : left.returnTo;
    if (target?.isConnected) target.focus();
  }, [focusLeftBehind, launcher]);

  const toggle = useCallback(() => {
    if (open) close();
    else openSupportMessenger();
  }, [open, close]);

  const style =
    viewportHeight !== null
      ? ({ '--msg-viewport-height': `${String(viewportHeight)}px` } as CSSProperties)
      : undefined;

  return (
    <div
      ref={rootRef}
      className={`${styles['root'] ?? ''} agi-modal-scope`}
      data-design="agi"
      data-support-widget=""
      data-open={open ? 'true' : 'false'}
      data-launcher={launcher ? 'true' : 'false'}
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      style={style}
      onKeyDown={(event) => {
        // On a phone the sheet's dialog keyboard hook answers Escape.
        if (event.key !== 'Escape' || !open || narrow) return;
        event.stopPropagation();
        close();
      }}
    >
      {open ? (
        <SupportMessenger
          panelId={panelId}
          view={view}
          requestCategory={request?.category ?? null}
          sessionEnded={sessionEnded}
          narrow={narrow}
          coarsePointer={coarsePointer}
          signedIn={signedIn}
          onSignInDoubted={recheck}
          surface={signedIn === true ? 'app' : 'marketing'}
          accessToken={accessToken}
          linkMode={accessToken !== null}
          nonce={nonce}
          openArticlesInNewTab={!launcher}
          onClose={close}
        />
      ) : null}
      {/* The ref is load-bearing: `close()` focuses it, which is what returns
          keyboard focus to the page after Escape. */}
      {launcher ? (
        <SupportLauncher ref={launcherRef} open={open} panelId={panelId} onToggle={toggle} />
      ) : null}
    </div>
  );
}

/**
 * The widget starts again when the signed-in account changes: whether the visitor is signed
 * in and an email link's token are held in it, and both belong to the account that left.
 */
export function SupportWidgetMount({
  launcher,
  nonce = '',
}: {
  launcher: boolean;
  /** The page's script nonce, for the sign-in client's loader. */
  nonce?: string;
}) {
  const account = useMessengerAccountEpoch();
  const focusLeftBehind = useRef<FocusLeftBehind | null>(null);
  return (
    <SupportWidget
      key={account}
      launcher={launcher}
      nonce={nonce}
      focusLeftBehind={focusLeftBehind}
    />
  );
}
