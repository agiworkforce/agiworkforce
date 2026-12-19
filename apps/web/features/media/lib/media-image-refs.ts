'use client';

import {
  MANAGED_MEDIA_IMAGE_REF_MAX_BYTES,
  type ManagedMediaImageRef,
} from '@agiworkforce/cloud-contracts';
import { payloadCeilingBytes } from '@/lib/payload-ceiling';

/**
 * An image a media request carries: bytes the browser holds, or a reference the
 * route already accepts. Bytes become a reference only when the request is
 * built, because only then is it known how much of the body they would take.
 */
export type MediaImageInput = Blob | ManagedMediaImageRef;

/** Room kept in the body for the prompt (4,000 characters, escaped) and the other fields. */
const REQUEST_FIELDS_HEADROOM_BYTES = 64 * 1024;

const BASE64_GROUP_BYTES = 3;
const BASE64_GROUP_CHARS = 4;

function base64Length(byteCount: number): number {
  return Math.ceil(byteCount / BASE64_GROUP_BYTES) * BASE64_GROUP_CHARS;
}

/**
 * The most base64 a request to every one of `endpoints` can carry inline. The
 * route's body ceiling is the binding limit: a body over it is refused with 413
 * before the route runs, so it is never worth sending.
 */
export function inlineImageBudget(endpoints: readonly string[]): number {
  const ceiling = Math.min(...endpoints.map(payloadCeilingBytes));
  return Math.max(0, ceiling - REQUEST_FIELDS_HEADROOM_BYTES);
}

const BYTES_PER_MEBIBYTE = 1024 * 1024;

/**
 * The most one image a media request may carry, however it travels. Uploading
 * moves an image out of the body; it does not raise what the model is given.
 */
export const MEDIA_IMAGE_TOO_LARGE_MESSAGE = `Images for a picture or video can be up to ${Math.floor(
  MANAGED_MEDIA_IMAGE_REF_MAX_BYTES / BYTES_PER_MEBIBYTE,
)} MB each. Attach a smaller image.`;

/** Thrown when an image is larger than a picture or video request can carry. */
export class MediaImageTooLargeError extends Error {
  constructor() {
    super(MEDIA_IMAGE_TOO_LARGE_MESSAGE);
    this.name = 'MediaImageTooLargeError';
  }
}

export interface MediaImageTransport {
  encode: (image: Blob) => Promise<string>;
  /** Stores the images and returns their asset ids, in order. */
  upload: (images: readonly Blob[]) => Promise<string[]>;
}

/**
 * Turns the inputs into references that fit one request body: the smallest
 * images go inline while the body has room, and the rest are uploaded first and
 * sent as `asset_id`, so a large photo no longer makes the whole request too
 * large to be read.
 */
export async function toMediaImageRefs(
  inputs: readonly MediaImageInput[],
  endpoints: readonly string[],
  transport: MediaImageTransport,
): Promise<ManagedMediaImageRef[]> {
  let remaining = inlineImageBudget(endpoints);
  const blobs: Blob[] = [];
  for (const input of inputs) {
    if (input instanceof Blob) {
      if (input.size > MANAGED_MEDIA_IMAGE_REF_MAX_BYTES) {
        throw new MediaImageTooLargeError();
      }
      if (!blobs.includes(input)) blobs.push(input);
    } else if ('b64_json' in input) {
      remaining -= input.b64_json.length;
    }
  }

  const inline: Blob[] = [];
  const stored: Blob[] = [];
  for (const blob of [...blobs].sort((a, b) => a.size - b.size)) {
    const cost = base64Length(blob.size);
    if (cost <= remaining) {
      inline.push(blob);
      remaining -= cost;
    } else {
      stored.push(blob);
    }
  }

  const [encoded, assetIds] = await Promise.all([
    Promise.all(inline.map((blob) => transport.encode(blob))),
    stored.length > 0 ? transport.upload(stored) : Promise.resolve([]),
  ]);
  if (assetIds.length !== stored.length) {
    throw new Error('An image could not be uploaded. Attach it again and retry.');
  }

  const refs = new Map<Blob, ManagedMediaImageRef>();
  inline.forEach((blob, index) => refs.set(blob, { b64_json: encoded[index]! }));
  stored.forEach((blob, index) => refs.set(blob, { asset_id: assetIds[index]! }));
  return inputs.map((input) => (input instanceof Blob ? refs.get(input)! : input));
}

/**
 * An image as the inline base64 a media route takes.
 *
 * `FileReader` rather than `Blob.arrayBuffer()` plus `btoa`: the reader is the
 * one path every browser and jsdom implement, and it hands back base64 already
 * encoded, so a multi-megapixel PNG never becomes a megabyte-long argument list.
 */
export function readImageAsBase64(image: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('The image could not be read.'));
    reader.onload = () => {
      const result = reader.result;
      const base64 = typeof result === 'string' ? result.slice(result.indexOf(',') + 1) : '';
      if (!base64) {
        reject(new Error('The image could not be read.'));
        return;
      }
      resolve(base64);
    };
    reader.readAsDataURL(image);
  });
}

const IMAGE_FILE_EXTENSIONS: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/** An upload needs a file name; an image drawn in the page has none of its own. */
export function asImageFile(image: Blob): File {
  if (image instanceof File) return image;
  const extension = IMAGE_FILE_EXTENSIONS[image.type.toLowerCase()] ?? 'png';
  return new File([image], `image.${extension}`, { type: image.type || 'image/png' });
}
