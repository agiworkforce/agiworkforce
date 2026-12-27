'use client';

import { useCallback, useEffect, useState, type ComponentType } from 'react';
import { toast } from 'sonner';
import { Button, translateUi, useUiTranslation } from '@agiworkforce/ui';

const PART_FAILED = "This part didn't load. Check your connection and try again.";

interface OnDemandOptions {
  Loading?: ComponentType;
  Failed?: ComponentType<{ onRetry: () => void }>;
}

type OnDemandProps<P> = P & {
  /** For a dialog, which has no place of its own to say this: closes it, and a toast says it. */
  onPartFailed?: (() => void) | undefined;
};

type OnDemandComponent<P> = ComponentType<OnDemandProps<P>> & { preload: () => void };

function PartFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useUiTranslation('errors');
  return (
    <div
      role="alert"
      className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center"
    >
      <p className="max-w-sm text-sm text-muted-foreground">
        {t('boundary.partFailed', PART_FAILED)}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        {t('boundary.tryAgain', 'Try again')}
      </Button>
    </div>
  );
}

/**
 * A component whose code is fetched when it is first needed. `next/dynamic` throws when that
 * fetch fails and keeps the failure for good, which replaces the whole page with the route's
 * error page when the connection is gone; here only the part's own place says so, and it can be
 * fetched again.
 */
export function onDemand<P extends object>(
  load: () => Promise<ComponentType<P>>,
  { Loading, Failed = PartFailed }: OnDemandOptions = {},
): OnDemandComponent<P> {
  let loaded: ComponentType<P> | null = null;
  const fetchPart = async (): Promise<ComponentType<P>> => (loaded ??= await load());

  function OnDemand({ onPartFailed, ...props }: OnDemandProps<P>) {
    const [Part, setPart] = useState<ComponentType<P> | null>(() => loaded);
    const [failed, setFailed] = useState(false);
    const missing = Part === null && !failed;

    useEffect(() => {
      if (!missing) return;
      let live = true;
      fetchPart().then(
        (component) => {
          if (live) setPart(() => component);
        },
        (error: unknown) => {
          console.error('[on-demand] a part of the page could not be loaded', error);
          if (live) setFailed(true);
        },
      );
      return () => {
        live = false;
      };
    }, [missing]);

    const retry = useCallback(() => setFailed(false), []);
    useEffect(() => {
      if (!failed) return;
      if (onPartFailed) {
        toast.error(translateUi('errors', 'boundary.partFailed', PART_FAILED));
        onPartFailed();
      }
      window.addEventListener('online', retry);
      return () => window.removeEventListener('online', retry);
    }, [failed, onPartFailed, retry]);

    if (Part) return <Part {...(props as unknown as P)} />;
    if (failed) return onPartFailed ? null : <Failed onRetry={retry} />;
    return Loading ? <Loading /> : null;
  }

  return Object.assign(OnDemand, {
    preload: () => {
      void fetchPart().catch(() => undefined);
    },
  });
}
