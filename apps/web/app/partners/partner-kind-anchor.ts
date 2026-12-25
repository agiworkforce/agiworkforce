import type { PartnerApplicationKind } from '@agiworkforce/cloud-contracts';

export const partnerKindAnchor = (kind: PartnerApplicationKind) => `apply-${kind}`;
