import 'server-only';

import { imageSize, isPng, pngSize, readUint32BE } from '@/lib/media/image-size';

const PNG_COLOR_TYPES_WITH_ALPHA = new Set([4, 6]);

function pngHasAlpha(bytes: Uint8Array): boolean {
  if (PNG_COLOR_TYPES_WITH_ALPHA.has(bytes[25]!)) return true;
  let offset = 8;
  while (offset + 8 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    if (type === 'tRNS') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    offset += 12 + length;
  }
  return false;
}

export function editMaskProblem(sourceBytes: Uint8Array, maskBytes: Uint8Array): string | null {
  if (!isPng(maskBytes)) {
    return 'The mask must be a PNG image. Draw the area to change, or upload a PNG mask.';
  }
  if (!pngHasAlpha(maskBytes)) {
    return 'The mask needs transparency: the transparent part marks the area to change.';
  }
  const source = imageSize(sourceBytes);
  const mask = pngSize(maskBytes);
  if (source && (source.width !== mask.width || source.height !== mask.height)) {
    return `The mask is ${mask.width}×${mask.height} but the image is ${source.width}×${source.height}. They must be the same size.`;
  }
  return null;
}
