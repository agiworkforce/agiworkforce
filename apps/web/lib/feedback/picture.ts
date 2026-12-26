'use client';

/**
 * The most a picture may weigh when a report is sent. The server takes 4 MiB, and the platform in
 * front of it refuses any body over 4.5 MB before the server sees it: as base64 a picture grows by
 * a third, so 3 MiB is what arrives.
 */
export const SENT_PICTURE_MAX_BYTES = 3 * 1024 * 1024;

const SHRINK_STEP = 0.75;
const MAX_SHRINKS = 10;
const FIRST_JPEG_QUALITY = 0.9;
const LATER_JPEG_QUALITY = 0.8;

export const PICTURE_TOO_LARGE_MESSAGE =
  'That picture could not be made small enough to send. Try a smaller one.';

/** What the picture in a base64 data URL weighs. */
export function pictureBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return (base64.length * 3) / 4 - padding;
}

function draw(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not draw the picture');
  // JPEG holds no transparency; without this a transparent area turns black.
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** The picture as a data URL of at most `maxBytes`: as it is when it fits, then smaller and smaller. */
export function encodePicture(
  source: CanvasImageSource,
  width: number,
  height: number,
  maxBytes: number = SENT_PICTURE_MAX_BYTES,
): string {
  let canvas = draw(source, width, height);
  const exact = canvas.toDataURL('image/png');
  if (pictureBytes(exact) <= maxBytes) return exact;
  for (let shrinks = 0; shrinks <= MAX_SHRINKS; shrinks += 1) {
    if (shrinks > 0) {
      const scale = SHRINK_STEP ** shrinks;
      canvas = draw(source, width * scale, height * scale);
    }
    const smaller = canvas.toDataURL(
      'image/jpeg',
      shrinks === 0 ? FIRST_JPEG_QUALITY : LATER_JPEG_QUALITY,
    );
    if (pictureBytes(smaller) <= maxBytes) return smaller;
  }
  throw new Error(PICTURE_TOO_LARGE_MESSAGE);
}

/** A picture somebody chose, made to fit. One that already does is left exactly as it is. */
export async function fitPicture(
  dataUrl: string,
  maxBytes: number = SENT_PICTURE_MAX_BYTES,
): Promise<string> {
  if (pictureBytes(dataUrl) <= maxBytes) return dataUrl;
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  return encodePicture(image, image.naturalWidth, image.naturalHeight, maxBytes);
}
