'use client';

import { useCallback, useMemo, useState } from 'react';
import { readConnectorOffer } from '@agiworkforce/cloud-contracts';
import {
  SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER,
  billingPlanCapabilityUpgradeMessage,
  canUseBillingPlanCapability,
} from '@agiworkforce/types';
import { ConnectorOfferCard, type ConnectorOfferRow } from '@agiworkforce/unified-chat';

import { OfficialConnectorLogo } from '@/features/connectors/components/OfficialConnectorLogo';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import { useConnectors } from '@/features/connectors/hooks/use-connectors';
import {
  connectorOfferDismissed,
  dismissConnectorOffer,
} from '@/features/connectors/lib/connector-offer-dismissals';
import { openUpgrade } from '@shared/lib/app-commands';

function connectorsLowestPlan() {
  return (
    SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER.find((tier) =>
      canUseBillingPlanCapability(tier, 'connectors'),
    ) ?? null
  );
}

/**
 * The reply's Connect card on web and the public Desktop. What it offers, and
 * each app's state, comes from the server on the reply (`connectorOffer`);
 * this only names and draws the apps, drops the ones connected since, and
 * wires Connect to the consent dialog with this reply as the continuation.
 * A Local or own-key reply never carries an offer and shows nothing.
 */
export function ConnectorOfferBlock({
  messageId,
  conversationId,
  offer,
  privacyMode,
}: {
  messageId: string;
  conversationId: string | undefined;
  offer: unknown;
  privacyMode?: string | undefined;
}) {
  const entries = useMemo(() => readConnectorOffer(offer), [offer]);
  const { connectedIds, mutatingIds, connect } = useConnectors();
  const [dismissed, setDismissed] = useState(() => connectorOfferDismissed(messageId));

  const rows = useMemo<ConnectorOfferRow[]>(() => {
    if (!entries) return [];
    const result: ConnectorOfferRow[] = [];
    for (const entry of entries) {
      if (connectedIds.has(entry.id)) continue;
      const connector = CONNECTORS.find((candidate) => candidate.id === entry.id);
      if (!connector) continue;
      result.push({
        id: entry.id,
        name: connector.name,
        description: connector.capabilitySummary,
        state: entry.state,
        busy: mutatingIds.has(entry.id),
        icon: (
          <OfficialConnectorLogo
            connector={connector}
            className="h-8 w-8 rounded-lg shadow-none [&>img]:max-h-5 [&>img]:max-w-5 [&>svg]:h-5 [&>svg]:w-5"
          />
        ),
      });
    }
    return result;
  }, [connectedIds, entries, mutatingIds]);

  const onConnect = useCallback(
    (connectorId: string) => {
      const connector = CONNECTORS.find((candidate) => candidate.id === connectorId);
      if (!connector || !conversationId) return;
      void connect(connectorId, connector.authType, {
        intent: { conversationId, messageId },
      });
    },
    [connect, conversationId, messageId],
  );

  const onUpgrade = useCallback(() => {
    const targetTier = connectorsLowestPlan();
    openUpgrade((href) => window.location.assign(href), {
      reason: billingPlanCapabilityUpgradeMessage('connectors'),
      ...(targetTier ? { targetTier } : {}),
    });
  }, []);

  const onDismiss = useCallback(() => {
    dismissConnectorOffer(messageId);
    setDismissed(true);
  }, [messageId]);

  if (dismissed || !conversationId || privacyMode === 'local' || privacyMode === 'byok') {
    return null;
  }
  return (
    <ConnectorOfferCard
      rows={rows}
      onConnect={onConnect}
      onUpgrade={onUpgrade}
      onDismiss={onDismiss}
    />
  );
}
