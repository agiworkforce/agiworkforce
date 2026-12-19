'use client';

import type { ManagedMediaImageRef } from '@agiworkforce/cloud-contracts';
import type { RequestAuthority } from '@/lib/identity/request-authority';
import { uploadChatAttachments } from '@features/chat/services/chat-attachment-upload';
import {
  asImageFile,
  readImageAsBase64,
  toMediaImageRefs,
  type MediaImageInput,
} from './media-image-refs';

/**
 * An image already uploaded for this session and conversation. A retry or a
 * recovery replays the same Blob, and it is sent as the same asset rather than
 * uploaded again.
 */
const uploadedImages = new WeakMap<Blob, { owner: string; ref: ManagedMediaImageRef }>();

function ownerKey(authority: RequestAuthority, conversationId: string | undefined): string {
  return [authority.session.userId, authority.session.sessionId, conversationId ?? ''].join('\n');
}

export interface MediaImageUploadContext {
  authority: RequestAuthority;
  conversationId?: string;
  signal?: AbortSignal;
}

export async function resolveMediaImageRefs(
  inputs: readonly MediaImageInput[],
  endpoints: readonly string[],
  context: MediaImageUploadContext,
): Promise<ManagedMediaImageRef[]> {
  if (inputs.length === 0) return [];
  const owner = ownerKey(context.authority, context.conversationId);
  const known = inputs.map((input) => {
    if (!(input instanceof Blob)) return input;
    const uploaded = uploadedImages.get(input);
    return uploaded?.owner === owner ? uploaded.ref : input;
  });
  return toMediaImageRefs(known, endpoints, {
    encode: readImageAsBase64,
    upload: async (images) => {
      const attachments = await uploadChatAttachments(
        images.map(asImageFile),
        {
          declineLargeFiles: true,
          ...(context.conversationId ? { conversationId: context.conversationId } : {}),
          ...(context.signal ? { signal: context.signal } : {}),
        },
        context.authority,
      );
      return attachments.map((attachment, index) => {
        const assetId = attachment.assetId ?? attachment.id;
        uploadedImages.set(images[index]!, { owner, ref: { asset_id: assetId } });
        return assetId;
      });
    },
  });
}
