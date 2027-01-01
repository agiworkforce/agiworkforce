import {
  createContext,
  memo,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Plug, RotateCw, ShieldAlert } from 'lucide-react';
import {
  CONNECTOR_ACCESS_PENDING_NOTE,
  connectorConnectAction,
  connectorConnectExplanation,
  connectorConnectHeadline,
  connectorRequestedAccess,
} from '@agiworkforce/cloud-contracts';
import { useUiTranslation } from '@agiworkforce/ui';

import { cn } from '../lib/utils';
import { buildConnectHref, type ConnectorConnectRequest } from '../lib/connector-connect-required';

/**
 * How a surface connects an app from this card: its own consent dialog and
 * sign-in, and the continuation of this reply once connected. A surface that
 * provides none gets a plain link to the verified start path.
 */
export interface ConnectorConnectHandler {
  connect: (request: ConnectorConnectRequest) => void;
}

const ConnectorConnectContext = createContext<ConnectorConnectHandler | null>(null);

export function ConnectorConnectProvider({
  value,
  children,
}: {
  value: ConnectorConnectHandler | null;
  children: ReactNode;
}) {
  return (
    <ConnectorConnectContext.Provider value={value}>{children}</ConnectorConnectContext.Provider>
  );
}

const MAX_VISIBLE_PERMISSIONS = 8;
const CONNECT_ACTION_CLASS =
  'inline-flex h-7 items-center justify-center whitespace-nowrap rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

export interface ConnectorConnectCardProps {
  request: ConnectorConnectRequest;
  onRetryTurn?: () => void;
  className?: string;
}

function ConnectorConnectCardImpl({ request, onRetryTurn, className }: ConnectorConnectCardProps) {
  const { t } = useUiTranslation('chat');
  const handler = useContext(ConnectorConnectContext);
  // Only for a surface without a handler: the plain link brings the person
  // back to the page they left, as it always has.
  const [returnPath, setReturnPath] = useState<string | null>(null);
  useEffect(() => {
    if (handler || typeof window === 'undefined') return;
    setReturnPath(`${window.location.pathname}${window.location.search}`);
  }, [handler]);
  const href = useMemo(
    () => (request.connectUrl ? buildConnectHref(request.connectUrl, returnPath) : null),
    [request.connectUrl, returnPath],
  );
  const headline = connectorConnectHeadline(request, t);
  const actionLabel = connectorConnectAction(request, t);
  const permissions = useMemo(() => connectorRequestedAccess(request.scopes), [request.scopes]);
  const visiblePermissions = permissions.slice(0, MAX_VISIBLE_PERMISSIONS);
  const hiddenPermissionCount = permissions.length - visiblePermissions.length;

  return (
    <div
      role="group"
      aria-label={headline}
      data-testid="connector-connect-card"
      data-connector-id={request.connectorId}
      className={cn(
        'rounded-lg border border-border bg-card p-3 text-sm',
        href === null ? 'border-dashed' : null,
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <div className="mt-0.5 shrink-0">
          {href === null ? (
            <ShieldAlert className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          ) : (
            <Plug className="h-4 w-4 text-primary" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="space-y-1">
            <p className="font-medium text-foreground">{headline}</p>
            <p className="text-xs text-muted-foreground">
              {connectorConnectExplanation(request, t)}
            </p>
          </div>

          {visiblePermissions.length > 0 ? (
            <div className="space-y-1">
              <p className="text-caption font-medium text-muted-foreground">
                {href === null
                  ? t('connectorConnect.wouldRequest', 'Would request')
                  : t('connectorConnect.willRequest', 'This will request')}
              </p>
              <ul
                className="space-y-1 text-xs text-muted-foreground"
                aria-label={t('connectorConnect.requestedPermissions', 'Requested permissions')}
              >
                {visiblePermissions.map((permission) => (
                  <li key={permission} className="break-words">
                    {permission}
                  </li>
                ))}
                {hiddenPermissionCount > 0 ? (
                  <li>
                    {t('connectorConnect.morePermissions', '+{{number}} more', {
                      number: hiddenPermissionCount,
                    })}
                  </li>
                ) : null}
              </ul>
            </div>
          ) : href !== null ? (
            <p className="text-caption text-muted-foreground" data-testid="connector-connect-note">
              {CONNECTOR_ACCESS_PENDING_NOTE}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {href !== null && handler ? (
              <button
                type="button"
                onClick={() => handler.connect(request)}
                data-testid="connector-connect-button"
                className={CONNECT_ACTION_CLASS}
              >
                {actionLabel}
              </button>
            ) : href !== null ? (
              <a href={href} data-testid="connector-connect-link" className={CONNECT_ACTION_CLASS}>
                {actionLabel}
              </a>
            ) : null}
            {onRetryTurn && href !== null ? (
              <button
                type="button"
                onClick={onRetryTurn}
                data-testid="connector-connect-retry"
                className="inline-flex h-7 items-center justify-center whitespace-nowrap rounded-md border border-border px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <RotateCw className="me-1 h-3 w-3" aria-hidden="true" />
                {t('connectorConnect.retryTurn', 'Retry this turn')}
              </button>
            ) : null}
          </div>

          {href !== null && handler ? (
            <p className="text-caption text-muted-foreground">
              {t(
                'connectorOffer.continuesWhenConnected',
                'This reply continues once {{app}} is connected, unless it already made a change.',
                { app: request.connectorName },
              )}
            </p>
          ) : href !== null && onRetryTurn ? (
            <p className="text-caption text-muted-foreground">
              {t('connectorOffer.retryAfterConnect', 'After connecting, run this turn again.')}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export const ConnectorConnectCard = memo(ConnectorConnectCardImpl);
ConnectorConnectCard.displayName = 'ConnectorConnectCard';
