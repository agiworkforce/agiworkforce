import { memo, type ReactNode } from 'react';
import { useUiTranslation } from '@agiworkforce/ui';

import { cn } from '../lib/utils';

/**
 * Under a reply that needs an app the person has not connected: one line
 * saying so, then a row per app with its icon, name and one-line description.
 * A connectable app offers Connect, an app on a plan without connectors
 * offers Upgrade, and an app that is not released says Coming soon as text,
 * with no control to press. Not now hides the card.
 *
 * Props only: the surface supplies the rows, the icons and what each button
 * does (its own connect, upgrade and routing), so nothing here assumes one
 * surface's account, billing or navigation.
 */

export type ConnectorOfferRowState = 'connect' | 'upgrade' | 'coming_soon';

export interface ConnectorOfferRow {
  id: string;
  name: string;
  description: string;
  state: ConnectorOfferRowState;
  icon?: ReactNode;
  busy?: boolean;
}

export interface ConnectorOfferCardProps {
  rows: readonly ConnectorOfferRow[];
  onConnect: (connectorId: string) => void;
  onUpgrade: (connectorId: string) => void;
  onDismiss: () => void;
  className?: string;
}

const PRIMARY_ACTION_CLASS =
  'inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60 pointer-coarse:min-h-11';
const QUIET_ACTION_CLASS =
  'inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 pointer-coarse:min-h-11';

function ConnectorOfferCardImpl({
  rows,
  onConnect,
  onUpgrade,
  onDismiss,
  className,
}: ConnectorOfferCardProps) {
  const { t } = useUiTranslation('chat');
  if (rows.length === 0) return null;

  const heading =
    rows.length === 1
      ? t('connectorOffer.needsApp', 'Needs {{app}} to continue', { app: rows[0]!.name })
      : t('connectorOffer.needsOneOf', 'Needs one of these apps to continue');
  const notNow = (
    <button
      type="button"
      onClick={onDismiss}
      data-testid="connector-offer-dismiss"
      className={QUIET_ACTION_CLASS}
    >
      {t('connectorOffer.notNow', 'Not now')}
    </button>
  );

  return (
    <section
      aria-label={heading}
      data-testid="connector-offer-card"
      className={cn(
        'my-3 max-w-lg rounded-xl border border-border/60 bg-muted/30 px-3 py-2.5',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{heading}</p>
        {rows.length > 1 ? notNow : null}
      </div>
      <ul className="mt-2 flex flex-col gap-2">
        {rows.map((row) => (
          <li
            key={row.id}
            data-testid="connector-offer-row"
            data-connector-id={row.id}
            data-state={row.state}
            className="flex items-center gap-3"
          >
            {row.icon ? <span className="shrink-0">{row.icon}</span> : null}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">{row.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {row.description}
              </span>
            </span>
            {rows.length === 1 ? notNow : null}
            {row.state === 'connect' ? (
              <button
                type="button"
                disabled={row.busy === true}
                onClick={() => onConnect(row.id)}
                data-testid="connector-offer-connect"
                className={PRIMARY_ACTION_CLASS}
              >
                {row.busy === true
                  ? t('connectorOffer.connecting', 'Connecting…')
                  : t('connectorOffer.connect', 'Connect')}
              </button>
            ) : row.state === 'upgrade' ? (
              <button
                type="button"
                onClick={() => onUpgrade(row.id)}
                data-testid="connector-offer-upgrade"
                className={PRIMARY_ACTION_CLASS}
              >
                {t('connectorOffer.upgrade', 'Upgrade')}
              </button>
            ) : (
              <span
                data-testid="connector-offer-coming-soon"
                className="shrink-0 whitespace-nowrap text-sm text-muted-foreground"
              >
                {t('connectorOffer.comingSoon', 'Coming soon')}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export const ConnectorOfferCard = memo(ConnectorOfferCardImpl);
ConnectorOfferCard.displayName = 'ConnectorOfferCard';
