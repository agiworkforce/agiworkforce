'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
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
import { Spinner } from '@agiworkforce/ui';
import { WebAppShell } from '@shared/components/layout/WebAppShell';
import {
  actOnAgiCode,
  hideAgiCode,
  onAgiCodeState,
  openAgiCodeThread,
  placeOf,
  showAgiCode,
  useNativeViewPlace,
} from '@/features/desktop-host';
import { toUserMessage } from '@/lib/user-error-message';
import { AGI_CODE_THREAD_PARAM, EARLIER_CODE_SESSIONS_PATH } from '../agi-code-tab';
import { CODE_ROUTES } from '../code-surface';
import pageStyles from '../CloudCodePage.module.css';
import { cn } from '@shared/lib/utils';
import styles from './AgiCodeSurface.module.css';

const COPIED_MS = 2_000;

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
 * over the place this page keeps for it; what is drawn here shows only while
 * AGI Code is not there.
 */
export function AgiCodeSurface() {
  const { t } = useTranslation('settings');
  const router = useRouter();
  const asked = useSearchParams().get(AGI_CODE_THREAD_PARAM);
  const place = useRef<HTMLDivElement>(null);
  const thread = useRef<string | null>(null);
  const focusNext = useRef(true);
  const [state, setState] = useState<AgiCodeState>(STOPPED_AGI_CODE);
  const [tooSmall, setTooSmall] = useState(false);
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
      place: (bounds: BrowserPaneBounds) => {
        const small = Math.min(bounds.width, bounds.height) < AGI_CODE_MIN_SIZE;
        setTooSmall(small);
        if (small) {
          void hideAgiCode().catch(() => undefined);
          return;
        }
        const threadId = thread.current;
        const focus = focusNext.current;
        thread.current = null;
        focusNext.current = false;
        void run(() =>
          threadId === null ? showAgiCode(bounds, focus) : openAgiCodeThread(bounds, threadId),
        );
      },
      conceal: () => void hideAgiCode().catch(() => undefined),
    }),
    [run],
  );

  useEffect(() => onAgiCodeState(setState), []);

  useEffect(() => {
    if (!isAgiCodeThreadId(asked) || !place.current) return;
    thread.current = asked;
    handlers.place(placeOf(place.current));
    router.replace(CODE_ROUTES.root);
  }, [asked, handlers, router]);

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
    <WebAppShell>
      <section
        className={cn('flex flex-col', styles['surface'])}
        aria-label={PRODUCT_NAMES.code}
        aria-keyshortcuts={AGI_CODE_SWITCH_KEY}
      >
        <div className="flex h-12 shrink-0 items-center justify-end px-2" data-app-header="">
          <Link className={styles['earlier']} href={EARLIER_CODE_SESSIONS_PATH}>
            {t('agiCode.earlier')}
          </Link>
        </div>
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
          {state.visible && (
            <p className="sr-only">
              {t('agiCode.switchHint', { ...names, key: AGI_CODE_SWITCH_KEY })}
            </p>
          )}
        </div>
      </section>
    </WebAppShell>
  );
}
