'use client';

import { useCallback, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { RouteLoading } from '@shared/components/RouteLoading';
import { useAgiCodePresence, useDesktopHost } from '@/features/desktop-host';
import { OpenAgiCodeProvider, asksForEarlierSessions } from './agi-code-tab';
import { CloudCodePage, type CloudCodePageProps } from './CloudCodePage';
import { CODE_COPY, CODE_ROUTES } from './code-surface';
import { AgiCodeSurface } from './components/AgiCodeSurface';

/**
 * The Code tab. An app that carries AGI Code opens it here once the person
 * turned it on; everywhere else, and for sessions from before, these are the
 * hosted screens.
 */
export function CodeTab(props: CloudCodePageProps) {
  const presence = useAgiCodePresence();
  const inApp = useDesktopHost() !== null;
  const router = useRouter();
  const search = useSearchParams().toString();
  // The hosted screens drop their part of the address once they have read it, and stay.
  const [earlier, setEarlier] = useState(false);
  const [left, setLeft] = useState<string | null>(null);
  const asks = asksForEarlierSessions(search);
  if (asks && !earlier && search !== left) setEarlier(true);
  if (!asks && left !== null) setLeft(null);

  const openAgiCode = useCallback(() => {
    setLeft(search);
    setEarlier(false);
    router.push(CODE_ROUTES.root);
  }, [router, search]);

  const isTab = props.sessionId === undefined && props.pane === undefined;
  if (isTab && !earlier && (!asks || search === left)) {
    if (presence === 'on') return <AgiCodeSurface />;
    if (inApp && presence === 'reading') return <RouteLoading label={CODE_COPY.loading} />;
  }
  return (
    <OpenAgiCodeProvider value={presence === 'on' ? openAgiCode : null}>
      <CloudCodePage {...props} />
    </OpenAgiCodeProvider>
  );
}
