'use client';

import { getModelMetadataById } from '@agiworkforce/types';

import { ProviderLogo } from '@features/chat/components/Composer/ProviderLogo';

/** The mark of whoever made an agent's model. */
export function CouncilModelMark({ model, size = 16 }: { model: string; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center"
      style={{ width: size + 4, height: size + 4 }}
    >
      <ProviderLogo providerKey={getModelMetadataById(model)?.developer} size={size} />
    </span>
  );
}
