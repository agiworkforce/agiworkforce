import {
  CONNECTOR_OFFER_HEADER,
  encodeConnectorOfferHeader,
  type ConnectorOffer,
} from '@agiworkforce/cloud-contracts';

/**
 * Names the apps the reply offers to connect. Header-carried because the
 * offer is decided from the request before the first frame, and every path
 * a reply can take (tool loop, single turn, non-streaming) sets it the same way.
 */
export function addConnectorOfferHeader(
  headers: Record<string, string>,
  processed: { connectorOffer?: ConnectorOffer | null },
): void {
  if (!processed.connectorOffer) return;
  headers[CONNECTOR_OFFER_HEADER] = encodeConnectorOfferHeader(processed.connectorOffer);
}
