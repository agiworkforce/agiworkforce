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
import { CONNECTOR_ACCESS_PENDING_NOTE } from '@agiworkforce/cloud-contracts';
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

const MAX_VISIBLE_SCOPES = 8;
const CONNECT_ACTION_CLASS =
  'inline-flex h-7 items-center justify-center whitespace-nowrap rounded-md bg-primary px-2.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

export interface ConnectorConnectCardProps {
  request: ConnectorConnectRequest;
  onRetryTurn?: () => void;
  className?: string;
}

function headlineFor(request: ConnectorConnectRequest): string {
  if (request.connectUrl === null) return `${request.connectorName} can’t be connected here`;
  switch (request.reason) {
    case 'not_connected':
      return `Connect ${request.connectorName}`;
    case 'insufficient_scope':
      return `${request.connectorName} needs more permission`;
    default:
      return `Reconnect ${request.connectorName}`;
  }
}

function explanationFor(request: ConnectorConnectRequest, toolLabel: string): string {
  if (request.connectUrl === null) {
    return `${toolLabel} needs your authorization, but this deployment has no ${request.connectorName} authorization app configured, so there is nothing to connect to yet.`;
  }
  switch (request.reason) {
    case 'not_connected':
      return `${toolLabel} needs access to your ${request.connectorName} account, which isn’t connected yet.`;
    case 'authorization_expired':
      return `Your ${request.connectorName} authorization expired or was revoked, so ${toolLabel} couldn’t run.`;
    case 'insufficient_scope':
      return `Your ${request.connectorName} authorization doesn’t cover what ${toolLabel} asked for.`;
    case 'authorization_unavailable':
      return `${request.connectorName} rejected the stored authorization for this account, so ${toolLabel} couldn’t run.`;
  }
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
  const actionLabel = `${request.reason === 'not_connected' ? 'Connect' : 'Reconnect'} ${request.connectorName}`;

  const toolLabel = `${request.connectorName} · ${request.toolName}`;
  const headline = headlineFor(request);
  const explanation = explanationFor(request, toolLabel);
  const visibleScopes = request.scopes.slice(0, MAX_VISIBLE_SCOPES);
  const hiddenScopeCount = request.scopes.length - visibleScopes.length;

  return (
    <div
      role="group"
      aria-label={headline}
      data-testid="connector-connect-card"
      data-connector-id={request.connectorId}
      className={cn(
        'rounded-lg border border-border/60 bg-muted/30 p-3 text-sm',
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
            <p className="text-xs text-muted-foreground">{explanation}</p>
            <p className="text-caption text-muted-foreground">
              Requested by <span className="font-mono">{request.qualifiedToolName}</span>
            </p>
          </div>

          {visibleScopes.length > 0 ? (
            <div className="space-y-1">
              <p className="text-caption font-medium text-muted-foreground">
                {href === null ? 'Would request' : 'This will request'}
              </p>
              <ul className="flex flex-wrap gap-1" aria-label="Requested permissions">
                {visibleScopes.map((scope) => (
                  <li
                    key={scope}
                    className="max-w-full truncate rounded-md bg-muted px-1.5 py-0.5 font-mono text-caption text-muted-foreground"
                    title={scope}
                  >
                    {scope}
                  </li>
                ))}
                {hiddenScopeCount > 0 ? (
                  <li className="rounded-md px-1.5 py-0.5 text-caption text-muted-foreground">
                    +{hiddenScopeCount} more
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
                Retry this turn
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
