import 'server-only';

import sharp, { type Metadata, type Sharp } from 'sharp';
import { CHAT_MODEL_IMAGE_ENVELOPE } from '@agiworkforce/cloud-contracts';

export type ModelImageEnvelope = typeof CHAT_MODEL_IMAGE_ENVELOPE;

export interface ModelImage {
  mimeType: string;
  data: Buffer;
  /** A sentence for the model when what it sees differs from the file in a way it should know. */
  note: string | null;
}

export class ModelImageUnreadableError extends Error {
  constructor(readonly filename: string) {
    super(`${filename} could not be read as an image.`);
    this.name = 'ModelImageUnreadableError';
  }
}

const FORMAT_MEDIA_TYPES: Readonly<Record<string, string>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

const LOSSY_QUALITY = 85;
const SHRINK_STEP = 0.75;
const SMALLEST_EDGE_PIXELS = 256;

function base64Length(bytes: number): number {
  return Math.ceil(bytes / 3) * 4;
}

type OutputFormat = 'jpeg' | 'png' | 'webp';

function encode(pipeline: Sharp, format: OutputFormat): Promise<Buffer> {
  if (format === 'jpeg') return pipeline.jpeg({ quality: LOSSY_QUALITY }).toBuffer();
  if (format === 'png') return pipeline.png({ compressionLevel: 9 }).toBuffer();
  return pipeline.webp({ quality: LOSSY_QUALITY, alphaQuality: 100 }).toBuffer();
}

/**
 * The most pixels a picture may declare before any decode of it starts. It is
 * sharp's own default made explicit, so it cannot move with a library upgrade
 * and every decode below enforces the same bound.
 */
export const MODEL_IMAGE_MAX_INPUT_PIXELS = 0x3fff * 0x3fff;

/**
 * What a full decode of one stored picture found. `repairable` decodes only
 * with a damaged chunk checksum tolerated (`failOn: 'truncated'`, the least
 * lenient setting that reads one); anything worse, such as a cut-off or
 * garbled data stream, is `unreadable` and is refused, never sent.
 */
export type ModelImageDecodeVerdict = 'intact' | 'repairable' | 'unreadable';

const MODEL_IMAGE_DECODE_VERDICTS: ReadonlySet<string> = new Set([
  'intact',
  'repairable',
  'unreadable',
]);

export function isModelImageDecodeVerdict(value: unknown): value is ModelImageDecodeVerdict {
  return typeof value === 'string' && MODEL_IMAGE_DECODE_VERDICTS.has(value);
}

async function decodes(data: Buffer, failOn: 'warning' | 'truncated'): Promise<boolean> {
  try {
    await sharp(data, { failOn, limitInputPixels: MODEL_IMAGE_MAX_INPUT_PIXELS }).stats();
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether every pixel decodes. Reading the header proves nothing about the
 * data after it: a PNG with a bad chunk checksum or a cut-off data stream has a
 * valid header, a browser draws it, and a provider may refuse the whole request
 * that carries it, on every later turn that replays it. `stats` reads every
 * pixel and returns only per-channel totals. A caller that sends the same
 * stored file on many turns keeps this verdict rather than decoding again.
 */
export async function checkModelImageDecode(data: Buffer): Promise<ModelImageDecodeVerdict> {
  if (await decodes(data, 'warning')) return 'intact';
  if (await decodes(data, 'truncated')) return 'repairable';
  const restored = withJpegEndRestored(data);
  return restored && (await decodes(restored, 'warning')) ? 'repairable' : 'unreadable';
}

const JPEG_END_MARKER = Buffer.from([0xff, 0xd9]);

/**
 * A JPEG that lacks only its closing end-of-image marker, with the marker put
 * back; `null` for anything else. Every pixel of such a file is present and a
 * browser draws it whole, but libvips calls it a premature end under any
 * `failOn`. Only a strict decode of the restored bytes counts: a JPEG cut off
 * inside its scan data also reads under `truncated` once the marker is added.
 */
function withJpegEndRestored(data: Buffer): Buffer | null {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
  if (data.subarray(-2).equals(JPEG_END_MARKER)) return null;
  return Buffer.concat([data, JPEG_END_MARKER]);
}

export interface PrepareModelImageOptions {
  /** A verdict already found for these exact bytes, so they are not decoded again. */
  decodeVerdict?: ModelImageDecodeVerdict;
}

/**
 * A still picture keeps its own format while it fits; a picture with
 * transparency only ever moves to another format that keeps the alpha channel.
 */
function formatsToTry(format: string, hasAlpha: boolean): OutputFormat[] {
  if (format === 'jpeg') return ['jpeg'];
  if (format === 'webp') return ['webp'];
  if (format === 'png' || format === 'gif') return ['png', 'webp'];
  return hasAlpha ? ['webp'] : ['jpeg'];
}

/**
 * The picture a model is handed for one attachment. The stored file is never
 * changed; this is the copy that travels in the request. A file inside the
 * envelope goes as it is. Anything larger, wider, animated or in a format some
 * route cannot read is decoded once and re-encoded, smaller each round, until
 * it fits. Re-encoding drops the camera metadata and applies the orientation.
 */
export async function prepareModelImage(
  data: Buffer,
  filename: string,
  envelope: ModelImageEnvelope = CHAT_MODEL_IMAGE_ENVELOPE,
  options: PrepareModelImageOptions = {},
): Promise<ModelImage> {
  let metadata: Metadata;
  try {
    metadata = await sharp(data, { limitInputPixels: MODEL_IMAGE_MAX_INPUT_PIXELS }).metadata();
  } catch {
    throw new ModelImageUnreadableError(filename);
  }
  const sourceType = FORMAT_MEDIA_TYPES[metadata.format];
  if (!sourceType || !metadata.width || !metadata.height) {
    throw new ModelImageUnreadableError(filename);
  }

  // A file a strict decoder refuses is sent only as a fresh encoding of what
  // the tolerant decoder reads from it, and never at all when that fails too.
  const verdict = options.decodeVerdict ?? (await checkModelImageDecode(data));
  if (verdict === 'unreadable') throw new ModelImageUnreadableError(filename);
  const damaged = verdict === 'repairable';
  const source = damaged ? (withJpegEndRestored(data) ?? data) : data;

  const animated = (metadata.pages ?? 1) > 1;
  const note = damaged
    ? `[${filename} has damaged image data; the model is shown the part that could be read]`
    : animated
      ? `[${filename} is animated; the model is shown its first frame only]`
      : null;
  const { width, height } = metadata.autoOrient;
  const longestEdge = Math.max(width, height);

  if (
    !damaged &&
    !animated &&
    envelope.mediaTypes.includes(sourceType) &&
    base64Length(data.byteLength) <= envelope.maxBase64Bytes &&
    longestEdge <= envelope.maxEdgePixels
  ) {
    return { mimeType: sourceType, data, note: null };
  }

  const formats = formatsToTry(metadata.format, metadata.hasAlpha);
  let edge = Math.min(longestEdge, envelope.maxEdgePixels);
  for (;;) {
    for (const format of formats) {
      let encoded: Buffer;
      try {
        encoded = await encode(
          sharp(source, {
            animated: false,
            autoOrient: true,
            limitInputPixels: MODEL_IMAGE_MAX_INPUT_PIXELS,
            ...(damaged ? { failOn: 'truncated' as const } : {}),
          }).resize({
            width: edge,
            height: edge,
            fit: 'inside',
            withoutEnlargement: true,
          }),
          format,
        );
      } catch {
        throw new ModelImageUnreadableError(filename);
      }
      if (base64Length(encoded.byteLength) <= envelope.maxBase64Bytes) {
        return { mimeType: FORMAT_MEDIA_TYPES[format]!, data: encoded, note };
      }
    }
    if (edge <= SMALLEST_EDGE_PIXELS) break;
    edge = Math.max(SMALLEST_EDGE_PIXELS, Math.floor(edge * SHRINK_STEP));
  }
  throw new ModelImageUnreadableError(filename);
}
