'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from '@agiworkforce/ui/i18n';
import {
  AGI_CODE_MIN_SIZE,
  AGI_CODE_SWITCH_KEY,
  STOPPED_AGI_CODE,
  isAgiCodeThreadId,
  type AgiCodeAction,
  type AgiCodeState,
  type BrowserPaneBounds,
} from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { SIDEBAR_EXPANDED_WIDTH, Spinner, SurfaceSwitch } from '@agiworkforce/ui';
import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { ProductNoticeHost } from '@shared/components/ProductNoticeHost';
import {
  actOnAgiCode,
  hideAgiCode,
  onAgiCodeAsk,
  onAgiCodeState,
  openAgiCodeSettings,
  openAgiCodeThread,
  placeOf,
  showAgiCode,
  useNativeViewPlace,
} from '@/features/desktop-host';
import { toUserMessage } from '@/lib/user-error-message';
import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';
import { AGI_CODE_SETTINGS_PARAM, AGI_CODE_THREAD_PARAM } from '../agi-code-tab';
import { CODE_ROUTES } from '../code-surface';
import pageStyles from '../CloudCodePage.module.css';
import { cn } from '@shared/lib/utils';
import styles from './AgiCodeSurface.module.css';

const COPIED_MS = 2_000;
const SHOWN_ATTRIBUTE = 'data-agi-code-shown';
const APP_SETTINGS_SECTION = 'desktop';

type Target = { thread: string } | 'settings';

// A zoomed window has a fractional size, and `innerWidth` rounds it.
const ROUNDING_PX = 1;

const fillsWindow = ({ x, y, width, height }: BrowserPaneBounds): boolean =>
  x < ROUNDING_PX &&
  y < ROUNDING_PX &&
  x + width > window.innerWidth - ROUNDING_PX &&
  y + height > window.innerHeight - ROUNDING_PX;

function targetIn(params: URLSearchParams): Target | null {
  const thread = params.get(AGI_CODE_THREAD_PARAM);
  if (isAgiCodeThreadId(thread)) return { thread };
  return params.has(AGI_CODE_SETTINGS_PARAM) ? 'settings' : null;
}

type Screen =
  | 'starting'
  | 'tooSmall'
  | 'elsewhere'
  | 'missing'
  | 'startFailed'
  | 'startTimeout'
  | 'stopped'
  | 'notAccepted';

const FAILURE_SCREENS = {
  missing: 'missing',
  'start-failed': 'startFailed',
  'start-timeout': 'startTimeout',
  stopped: 'stopped',
  'not-accepted': 'notAccepted',
} as const satisfies Record<NonNullable<AgiCodeState['failure']>, Screen>;

/** What each screen offers, the first one being the way on. */
const SCREEN_ACTIONS: Record<Screen, readonly AgiCodeAction[]> = {
  starting: [],
  tooSmall: [],
  elsewhere: ['open-app', 'retry'],
  missing: ['retry'],
  startFailed: ['retry', 'copy-details'],
  startTimeout: ['retry', 'copy-details'],
  stopped: ['retry', 'copy-details'],
  notAccepted: ['retry', 'copy-details'],
};

const ACTION_LABELS: Record<AgiCodeAction, string> = {
  retry: 'agiCode.tryAgain',
  'copy-details': 'agiCode.copyDetails',
  'open-app': 'agiCode.openApp',
};

function screenFor(state: AgiCodeState, tooSmall: boolean): Screen {
  if (tooSmall) return 'tooSmall';
  if (state.failure !== null) return FAILURE_SCREENS[state.failure];
  return state.status === 'open-elsewhere' ? 'elsewhere' : 'starting';
}

/**
 * The Code tab in an app that carries AGI Code. The app draws AGI Code itself,
 * over the place this page keeps for it, which is the whole window; what is drawn here shows only while
 * AGI Code is not there.
 */
export function AgiCodeSurface() {
  const { t } = useTranslation('settings');
  const router = useRouter();
  const { openSettings } = useSettingsModal();
  const search = useSearchParams().toString();
  const place = useRef<HTMLDivElement>(null);
  const target = useRef<Target | null>(null);
  const focusNext = useRef(true);
  const [state, setState] = useState<AgiCodeState>(STOPPED_AGI_CODE);
  const [tooSmall, setTooSmall] = useState(false);
  const [alone, setAlone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const run = useCallback(
    async (work: () => Promise<AgiCodeState>): Promise<boolean> => {
      try {
        setState(await work());
        setError(null);
        return true;
      } catch (cause: unknown) {
        setError(toUserMessage(cause, t('agiCode.startFailed.body')));
        return false;
      }
    },
    [t],
  );

  const handlers = useMemo(
    () => ({
      place: (bounds: BrowserPaneBounds, returning = false) => {
        setAlone(fillsWindow(bounds));
        const small = Math.min(bounds.width, bounds.height) < AGI_CODE_MIN_SIZE;
        setTooSmall(small);
        if (small) {
          void hideAgiCode().catch(() => undefined);
          return;
        }
        const next = target.current;
        const focus = focusNext.current || returning;
        target.current = null;
        focusNext.current = false;
        void run(() => {
          if (next === null) return showAgiCode(bounds, focus);
          if (next === 'settings') return openAgiCodeSettings(bounds);
          return openAgiCodeThread(bounds, next.thread);
        });
      },
      conceal: () => void hideAgiCode().catch(() => undefined),
    }),
    [run],
  );

  useEffect(() => onAgiCodeState(setState), []);

  useEffect(
    () =>
      onAgiCodeAsk((asked) => {
        if (asked === 'home') router.push(CODE_ROUTES.chat);
        else openSettings(APP_SETTINGS_SECTION);
      }),
    [openSettings, router],
  );

  useLayoutEffect(() => {
    if (!state.visible) return undefined;
    const root = document.documentElement;
    root.setAttribute(SHOWN_ATTRIBUTE, '');
    return () => root.removeAttribute(SHOWN_ATTRIBUTE);
  }, [state.visible]);

  useEffect(() => {
    const next = targetIn(new URLSearchParams(search));
    if (next === null || !place.current) return;
    target.current = next;
    handlers.place(placeOf(place.current));
    router.replace(CODE_ROUTES.root);
  }, [handlers, router, search]);

  useNativeViewPlace(place, true, handlers);

  const act = async (action: AgiCodeAction) => {
    focusNext.current = true;
    if ((await run(() => actOnAgiCode(action))) && action === 'copy-details') setCopied(true);
  };

  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const screen = screenFor(state, tooSmall);
  const names = { code: PRODUCT_NAMES.code, desktop: PRODUCT_NAMES.desktop };

  return (
    <WebAppShell rail={false}>
      <section
        className={cn('flex flex-col', styles['surface'])}
        aria-label={PRODUCT_NAMES.code}
        aria-keyshortcuts={alone ? undefined : AGI_CODE_SWITCH_KEY}
      >
        {!state.visible && (
          <div className={styles['switch']} style={{ width: SIDEBAR_EXPANDED_WIDTH }}>
            <SurfaceSwitch
              current="code"
              onHome={() => router.push(CODE_ROUTES.chat)}
              onCode={() => router.push(CODE_ROUTES.root)}
            />
          </div>
        )}
        <div ref={place} className={styles['place']}>
          {!state.visible && (
            <div className={styles['panel']}>
              {screen === 'starting' && error === null && (
                <Spinner size="lg" className="text-muted-foreground" aria-hidden="true" />
              )}
              <div role="status" aria-live="polite" className="contents">
                <h1>{t(`agiCode.${screen}.title`, names)}</h1>
                <p>{error ?? t(`agiCode.${screen}.body`, names)}</p>
              </div>
              <div className={styles['actions']}>
                {SCREEN_ACTIONS[screen].map((action, index) => (
                  <button
                    key={action}
                    type="button"
                    className={pageStyles[index === 0 ? 'primaryButton' : 'secondaryButton']}
                    onClick={() => void act(action)}
                  >
                    {action === 'copy-details' && copied
                      ? t('agiCode.copied')
                      : t(ACTION_LABELS[action], names)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {state.visible && !alone && (
            <p className="sr-only">
              {t('agiCode.switchHint', { ...names, key: AGI_CODE_SWITCH_KEY })}
            </p>
          )}
        </div>
        {!state.visible && (
          <div className="mx-auto w-full max-w-3xl shrink-0 px-4">
            <ProductNoticeHost atTheBox />
          </div>
        )}
      </section>
    </WebAppShell>
  );
}
