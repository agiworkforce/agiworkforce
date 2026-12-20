'use client';

import { useState } from 'react';
import { Button, Spinner } from '@agiworkforce/ui';
import { PRODUCT_COPYRIGHT_NAME } from '@agiworkforce/types';
import {
  connectorToolAvailability,
  type ConnectorCapabilityTool,
} from '@agiworkforce/cloud-contracts';

/** Starts the connector's reconnect; a returned string says why it could not start. */
export type ReconnectConnector = () => Promise<string | void> | string | void;

export const WITHHELD_TOOLS_HEADING = 'Not available with this connection';

export function needsReconnectCopy(connectorName: string, count: number): string {
  return `${count === 1 ? 'This tool needs' : 'These tools need'} a permission that reconnecting ${connectorName} adds.`;
}

export function notRequestedCopy(connectorName: string, count: number): string {
  return count === 1
    ? `${PRODUCT_COPYRIGHT_NAME} does not ask ${connectorName} for the permission this tool needs, so it is not available.`
    : `${PRODUCT_COPYRIGHT_NAME} does not ask ${connectorName} for the permission these tools need, so they are not available.`;
}

export function reconnectLabel(connectorName: string): string {
  return `Reconnect ${connectorName}`;
}

function reconnectingLabel(connectorName: string): string {
  return `Opening the ${connectorName} sign-in`;
}

export function hasWithheldTools(tools: readonly ConnectorCapabilityTool[]): boolean {
  return tools.some((tool) => connectorToolAvailability(tool) !== 'available');
}

function ToolNames({ names }: { names: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {names.map((name) => (
        <li
          key={name}
          className="max-w-full truncate rounded-md bg-muted px-2 py-1 text-caption text-muted-foreground"
        >
          {name}
        </li>
      ))}
    </ul>
  );
}

/**
 * Names the tools this connection cannot run, so they are not dropped silently, without
 * offering a permission control for any of them.
 */
export function WithheldConnectorTools({
  connectorName,
  tools,
  onReconnect,
}: {
  connectorName: string;
  tools: readonly ConnectorCapabilityTool[];
  onReconnect?: ReconnectConnector;
}) {
  const [reconnecting, setReconnecting] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const unlockable = tools
    .filter((tool) => connectorToolAvailability(tool) === 'needs-reconnect')
    .map((tool) => tool.name);
  const notRequested = tools
    .filter((tool) => connectorToolAvailability(tool) === 'not-requested')
    .map((tool) => tool.name);
  if (unlockable.length === 0 && notRequested.length === 0) return null;

  const reconnect = async () => {
    if (!onReconnect) return;
    setReconnecting(true);
    setRefusal(null);
    try {
      const outcome = await onReconnect();
      if (typeof outcome === 'string' && outcome.length > 0) setRefusal(outcome);
    } finally {
      setReconnecting(false);
    }
  };

  return (
    <section
      aria-label={WITHHELD_TOOLS_HEADING}
      className="space-y-3 rounded-lg border border-border/80 p-3"
      data-testid="withheld-connector-tools"
    >
      <h4 className="text-xs font-semibold text-foreground">
        {WITHHELD_TOOLS_HEADING}{' '}
        <span className="font-normal text-muted-foreground">
          ({unlockable.length + notRequested.length})
        </span>
      </h4>
      {unlockable.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {needsReconnectCopy(connectorName, unlockable.length)}
          </p>
          <ToolNames names={unlockable} />
          {onReconnect ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={reconnecting}
                onClick={() => void reconnect()}
                className="pointer-coarse:min-h-11"
              >
                {reconnectLabel(connectorName)}
              </Button>
              {reconnecting ? (
                <Spinner
                  size="sm"
                  className="h-3.5 w-3.5"
                  aria-label={reconnectingLabel(connectorName)}
                />
              ) : null}
            </div>
          ) : null}
          {refusal ? (
            <p role="alert" className="text-xs text-danger-text">
              {refusal}
            </p>
          ) : null}
        </div>
      ) : null}
      {notRequested.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {notRequestedCopy(connectorName, notRequested.length)}
          </p>
          <ToolNames names={notRequested} />
        </div>
      ) : null}
    </section>
  );
}
