'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  useCapability,
  useCapabilityDecision,
  type HomeStarterRequirement,
} from '@agiworkforce/unified-chat';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import { useConnectors } from '@/features/connectors/hooks/use-connectors';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useBoundedWait } from '@shared/hooks/use-bounded-wait';
import { IMAGE_MODELS } from '../lib/imageGenerationOptions';
import { useMediaModelAvailability } from './use-media-model-availability';

const CONNECTED_ENOUGH = 3;
const DEVICE_ONLY_CATEGORY = 'Exclusive';
const HIGH_IMPACT_RISK = 'high-impact';
export const CONNECTOR_SUGGESTIONS_DISMISSED_KEY = 'agi-new-chat-connector-suggestions-dismissed';

/** The plan-side answer the + menu's Create image row and the image starter share. */
export function useImageGenerationAllowed(isFreeTrial: boolean): boolean {
  const billingPolicyReady = useBillingStore(isBillingPolicyReady);
  const canUseImages = useCapability('canUseImages');
  return billingPolicyReady && !isFreeTrial && canUseImages;
}

/** True when the plan, not a device or a setting, is what keeps connectors closed. */
export function useConnectorsNeedUpgrade(): boolean {
  const decision = useCapabilityDecision('canUseConnectors');
  return decision?.allowed === false && decision.reason === 'requires_upgrade';
}

function readConnectorSuggestionsDismissed(): boolean {
  try {
    return window.localStorage.getItem(CONNECTOR_SUGGESTIONS_DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export interface HomeStarterEligibility {
  /**
   * False until the plan, the connector list and the list of picture models have answered. When the
   * last of them takes too long the suggestions come without a picture, and stay that way.
   */
  settled: boolean;
  isEligible: (requirement: HomeStarterRequirement) => boolean;
}

export function useHomeStarterEligibility({
  isFreeTrial,
  hostCanGenerateImage,
}: {
  isFreeTrial: boolean;
  hostCanGenerateImage: boolean;
}): HomeStarterEligibility {
  const imageAllowed = useImageGenerationAllowed(isFreeTrial);
  const connectorsNeedUpgrade = useConnectorsNeedUpgrade();
  const billingPolicyReady = useBillingStore(isBillingPolicyReady);
  const billingFailed = useBillingStore((state) => state.error !== null);
  const { connectedIds, availableIds, loading, error } = useConnectors();
  const [dismissed] = useState(readConnectorSuggestionsDismissed);

  const hasConnectableApp = useMemo(
    () =>
      CONNECTORS.some(
        (connector) =>
          availableIds.has(connector.id) &&
          !connectedIds.has(connector.id) &&
          connector.category !== DEVICE_ONLY_CATEGORY &&
          connector.riskClass !== HIGH_IMPACT_RISK,
      ),
    [availableIds, connectedIds],
  );

  const connectEligible =
    !dismissed &&
    !connectorsNeedUpgrade &&
    !loading &&
    !error &&
    connectedIds.size < CONNECTED_ENOUGH &&
    hasConnectableApp;
  const media = useMediaModelAvailability();
  const mayMakeImages = imageAllowed && hostCanGenerateImage;
  const images = useBoundedWait(mayMakeImages && media.status === 'loading');
  const imageEligible =
    mayMakeImages &&
    !images.gaveUp &&
    media.status === 'ready' &&
    IMAGE_MODELS.some((model) => media.admissionFor(model.id)?.state === 'enabled');
  const settled =
    (billingPolicyReady || billingFailed) && (connectorsNeedUpgrade || !loading) && !images.waits;

  const isEligible = useCallback(
    (requirement: HomeStarterRequirement) =>
      requirement === 'imageGeneration' ? imageEligible : connectEligible,
    [connectEligible, imageEligible],
  );

  return useMemo(() => ({ settled, isEligible }), [isEligible, settled]);
}
